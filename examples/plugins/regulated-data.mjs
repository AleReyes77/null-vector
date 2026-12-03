// SPDX-License-Identifier: AGPL-3.0-or-later
// Example NULL VECTOR plugin: regulated data needs verified evidence, not just observations.
//
//   null-vector analyze examples/clinica.yaml --plugin ./examples/plugins/regulated-data.mjs
//
// Health and card data are usually regulated: for assets that hold them, encryption and logging must be
// *verified* (tested, with a date), not only observed or inferred. A plugin is code that runs with your
// permissions: load only plugins you trust.

const REGULATED = /health|salud|medical|clinic|card|tarjeta|pci/i;
const REQUIRED = ['encryption', 'logging'];

export default {
  name: 'regulated-data',
  version: '1.0.0',
  tier: 'community',
  detectors: [
    {
      id: 'regulated-data-needs-verification',
      category: 'evidence',
      summary: {
        en: 'Assets holding regulated data need verified encryption and logging.',
        es: 'Los activos con datos regulados necesitan cifrado y registros verificados.',
      },
      detect(ctx) {
        const out = [];
        for (const ak of ctx.map) {
          const regulated = ak.asset.data.filter((d) => REGULATED.test(d));
          if (regulated.length === 0) continue;
          for (const aspect of REQUIRED) {
            const cell = ctx.cell(ak.asset.id, aspect);
            if (cell && cell.state === 'verified' && cell.coverage >= 0.8) continue;
            out.push({
              key: `${ak.asset.id}/${aspect}`,
              severity: ctx.severity(ak.impact, 3, cell ? cell.uncertainty : 1),
              asset: ak.asset.id,
              aspect,
              zone: `${ak.asset.id}/${aspect}`,
              title: ctx.t(
                `${ctx.assetLabel(ak.asset.id)} needs verified evidence of ${ctx.aspectLabel(aspect).toLowerCase()} (regulated data: ${regulated.join(', ')})`,
                `${ctx.assetLabel(ak.asset.id)} necesita evidencia verificada de ${ctx.aspectLabel(aspect).toLowerCase()} (datos regulados: ${regulated.join(', ')})`,
              ),
              explanation: ctx.t(
                `Its current state is “${cell ? cell.state : 'not-evaluated'}”. Regulators and auditors ask for evidence that was tested, with a date.`,
                `Su estado actual es «${cell ? cell.state : 'not-evaluated'}». Los reguladores y auditores piden evidencia probada y fechada.`,
              ),
              suggestion: ctx.t('Test it and record the result, the source and the date.', 'Pruébalo y registra el resultado, la fuente y la fecha.'),
              locations: cell && cell.ref ? [cell.ref] : [],
            });
          }
        }
        return out;
      },
    },
  ],
};
