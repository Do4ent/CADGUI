import type {ExactModelState, KernelOutput, KernelRequest} from './types';

// A loaded recipe must describe the stored shape before it can drive edits or
// surface exports. Never replace a mismatched body or rebind its face indices.
export async function verifyParametricBodies(
  model: ExactModelState, execute: (request: KernelRequest) => Promise<KernelOutput>,
): Promise<void> {
  for (const body of model.bodies) {
    if (!body.tube && !body.sheetMetal) continue;
    const rebuilt = await execute(body.tube
      ? {op: 'tube', parameters: body.tube}
      : {op: 'sheet-metal', parameters: body.sheetMetal!});
    if (typeof rebuilt === 'string' || rebuilt.brep !== body.brep) {
      const name = body.tube ? 'трубы' : 'листовой детали';
      throw Error(`Параметры ${name} не соответствуют сохранённой геометрии BREP`);
    }
  }
}
