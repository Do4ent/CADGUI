import {useEffect, useMemo} from 'react';
import type {ThreeEvent, ThreeElements} from '@react-three/fiber';
import {createPipeGeometry} from './pipeGeometry';

type Props = {
  outerRadius: number;
  innerRadius: number;
  length: number;
  material: ThreeElements['meshStandardMaterial'];
  edgeColor?: string;
  onSelect: (event: ThreeEvent<MouseEvent>) => void;
};

export function PipeMesh({outerRadius, innerRadius, length, material, edgeColor, onSelect}: Props) {
  const geometry = useMemo(() => createPipeGeometry(outerRadius, innerRadius, length), [outerRadius, innerRadius, length]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  return <mesh geometry={geometry} castShadow receiveShadow onClick={onSelect}>
    <meshStandardMaterial {...material}/>
    {edgeColor && <lineSegments>
      <edgesGeometry args={[geometry, 20]}/>
      <lineBasicMaterial color={edgeColor} clippingPlanes={material.clippingPlanes}/>
    </lineSegments>}
  </mesh>;
}
