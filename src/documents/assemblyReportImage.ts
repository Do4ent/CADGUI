import {Quaternion, Vector3} from 'three';
import type {KernelMesh} from '../kernel/types';
import type {AssemblyWorldPose} from './assemblyMates';

type ReportOccurrence = {mesh: KernelMesh; pose: AssemblyWorldPose};

const width = 800;
const height = 400;
const margin = 30;
const cyan = [46, 190, 225];
const orange = [255, 155, 54];
const camera = new Vector3(1, 1, 1).normalize();
const right = new Vector3(-1, 1, 0).normalize();
const up = new Vector3().crossVectors(camera, right);
const light = new Vector3(-0.3, -0.5, 1).normalize();

function project({mesh, pose}: ReportOccurrence, origin: Vector3) {
  const rotation = new Quaternion(...pose.quaternion);
  const position = new Vector3(...pose.position).sub(origin);
  const vertex = new Vector3();
  const points = new Float64Array(mesh.positions.length);
  for (let i = 0; i < points.length; i += 3) {
    vertex.fromArray(mesh.positions, i).applyQuaternion(rotation).add(position);
    points[i] = vertex.dot(right);
    points[i + 1] = -vertex.dot(up);
    points[i + 2] = vertex.dot(camera);
  }
  return points;
}

function fit(points: Float64Array[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const vertices of points) {
    for (let i = 0; i < vertices.length; i += 3) {
      minX = Math.min(minX, vertices[i]);
      minY = Math.min(minY, vertices[i + 1]);
      maxX = Math.max(maxX, vertices[i]);
      maxY = Math.max(maxY, vertices[i + 1]);
    }
  }
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const scale = Math.min(
    spanX > 0 ? (width - 2 * margin) / spanX : Infinity,
    spanY > 0 ? (height - 2 * margin) / spanY : Infinity,
  );
  for (const vertices of points) {
    for (let i = 0; i < vertices.length; i += 3) {
      vertices[i] = width / 2 + (vertices[i] - minX - spanX / 2) * scale;
      vertices[i + 1] = height / 2 + (vertices[i + 1] - minY - spanY / 2) * scale;
      vertices[i + 2] *= scale;
    }
  }
}

function rasterize(points: Float64Array, indices: Uint32Array) {
  const depth = new Float64Array(width * height).fill(-Infinity);
  const shade = new Float32Array(depth.length);
  const edgeAB = new Vector3(), edgeAC = new Vector3(), normal = new Vector3();
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
    const x = points[a], y = points[a + 1], z = points[a + 2];
    edgeAB.set(points[b] - x, points[b + 1] - y, points[b + 2] - z);
    edgeAC.set(points[c] - x, points[c + 1] - y, points[c + 2] - z);
    normal.crossVectors(edgeAB, edgeAC);
    if (!normal.z) continue;
    const determinant = normal.z;
    // The projected Y axis points down. Light the side facing the viewer.
    const diffuse = Math.max(0, normal.normalize().dot(light) * Math.sign(determinant));
    const intensity = 0.59 + 0.41 * diffuse;

    const minX = Math.max(0, Math.floor(Math.min(x, points[b], points[c])));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(x, points[b], points[c])));
    const minY = Math.max(0, Math.floor(Math.min(y, points[b + 1], points[c + 1])));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(y, points[b + 1], points[c + 1])));
    for (let py = minY; py <= maxY; py++) {
      const dy = py + 0.5 - y;
      for (let px = minX; px <= maxX; px++) {
        const dx = px + 0.5 - x;
        const u = (dx * edgeAC.y - dy * edgeAC.x) / determinant;
        const v = (dy * edgeAB.x - dx * edgeAB.y) / determinant;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const sampleDepth = z + u * edgeAB.z + v * edgeAC.z;
        const pixel = py * width + px;
        if (sampleDepth <= depth[pixel]) continue;
        depth[pixel] = sampleDepth;
        shade[pixel] = intensity;
      }
    }
  }
  return {depth, shade};
}

function atSilhouette(depth: Float64Array, pixel: number) {
  return depth[pixel - 1] === -Infinity || depth[pixel + 1] === -Infinity ||
    depth[pixel - width] === -Infinity || depth[pixel + width] === -Infinity;
}

/** Render the two positioned mesh snapshots with a fixed orthographic isometric camera. */
export function renderReportPair(a: ReportOccurrence, b: ReportOccurrence): string {
  const origin = new Vector3(...a.pose.position);
  const first = project(a, origin);
  const second = project(b, origin);
  fit([first, second]);

  // Keep each front surface so overlap retains both component colors.
  const aLayer = rasterize(first, a.mesh.indices);
  const bLayer = rasterize(second, b.mesh.indices);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Assembly report image canvas is unavailable.');
  const image = context.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    const background = 250 - Math.round(14 * y / height);
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x;
      const aDepth = aLayer.depth[pixel];
      const bDepth = bLayer.depth[pixel];
      const hasA = aDepth !== -Infinity;
      const hasB = bDepth !== -Infinity;

      const edgeA = hasA && atSilhouette(aLayer.depth, pixel);
      const edgeB = hasB && atSilhouette(bLayer.depth, pixel);
      let weightA = Number(hasA);
      if (hasA && hasB) {
        if (edgeA !== edgeB) {
          weightA = edgeA ? 0.92 : 0.08;
        } else if (Math.abs(aDepth - bDepth) < 0.05) {
          // Alternate accents when coincident surfaces have no useful depth order.
          weightA = Math.floor((x + y) / 6) % 2 === 0 ? 0.84 : 0.16;
        } else {
          weightA = aDepth > bDepth ? 0.76 : 0.24;
        }
      }
      const weightB = 1 - weightA;
      const outline = edgeA || edgeB ? 0.72 : 1;
      for (let channel = 0; channel < 3; channel++) {
        image.data[4 * pixel + channel] = hasA || hasB
          ? outline * (weightA * cyan[channel] * aLayer.shade[pixel] + weightB * orange[channel] * bLayer.shade[pixel])
          : background + channel * 2;
      }
      image.data[4 * pixel + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}
