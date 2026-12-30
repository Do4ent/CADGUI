import type {ExactModelState, KernelOutput, KernelRequest} from './types';

// A loaded recipe must describe the stored shape before it can drive edits or
// surface exports. Never replace a mismatched body or rebind its face indices.
export async function verifyParametricBodies(
  model: ExactModelState, execute: (request: KernelRequest) => Promise<KernelOutput>,
): Promise<void> {
  for (const body of model.bodies) {
    const request: KernelRequest | undefined = body.tubeRoute ? {op:'tube-route', parameters:body.tubeRoute}
      : body.sheetStrip ? {op:'sheet-strip', parameters:body.sheetStrip}
      : body.sheetZ ? {op:'sheet-z', parameters:body.sheetZ}
      : body.tube ? {op:'tube', parameters:body.tube}
      : body.sheetMetal ? {op:'sheet-metal', parameters:body.sheetMetal} : undefined;
    if (!request) continue;
    const rebuilt = await execute(request);
    if (typeof rebuilt === 'string' || rebuilt.brep !== body.brep) {
      const name = body.tube || body.tubeRoute ? 'трубы' : 'листовой детали';
      throw Error(`Параметры ${name} не соответствуют сохранённой геометрии BREP`);
    }
  }
}
