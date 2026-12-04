// Carga inicial da simulação de custo, tirada da planilha "SIMULAÇÃO AJUSTE PRODUÇÃO -
// COMPOSTO ORGÂNICO" (abas PREMISSAS, FORMULAÇÕES ATUAIS, Formulação Baixando Fosfato e
// PLANEJAMENTO 26.27). Usada só quando a Adubação ainda não tem simulação salva; depois tudo
// é editado no site.
import { compostPrefix, normalizeFertSim, type FertSim } from "./fert-sim";

const esterco = { N: 0.0095, P: 0.0145, K: 0.0031 };
const cama = { N: 0.014, P: 0.0199, K: 0.0222 };
const casquinha = { N: 0.0113, P: 0.0075, K: 0.0034 };
const op = 53.9903; // custo operacional da produção do composto (R$/t)
const bio = 2.31; // biológicos (R$/t)

export const fertSimSeed: FertSim = normalizeFertSim({
  dollar: 5.5048,
  products: [
    { id: "kcl", name: "KCL", currency: "USD", price: 495, freight: 0, guarantee: { K: 0.6 } },
    { id: "ssp20", name: "SSP 20%", currency: "USD", price: 400, freight: 95, guarantee: { P: 0.2, S: 0.08 } },
    { id: "ssp21", name: "SSP 21%", currency: "USD", price: 417, freight: 0, guarantee: { P: 0.21 } },
    { id: "map", name: "MAP 11-52-00", currency: "USD", price: 1050, freight: 147, guarantee: { N: 0.11, P: 0.52 } },
    { id: "ureia", name: "UREIA", currency: "USD", price: 620, freight: 0, guarantee: { N: 0.45 } },
    { id: "sulfato", name: "SULFATO AMONIO", currency: "USD", price: 410, freight: 0, guarantee: { N: 0.21 } },
    { id: "boro", name: "BORO (ULEXITA)", currency: "USD", price: 650, freight: 0, guarantee: { B: 0.1 } },
    { id: "202020", name: "20-00-20", currency: "USD", price: 648, freight: 0, guarantee: { N: 0.2, K: 0.2 } },
    { id: "np0130", name: "NP 01 30 00 9S", currency: "USD", price: 640, freight: 0, guarantee: { N: 0.01, P: 0.3, S: 0.09 } },
    { id: "supertriplo", name: "SUPERTRIPLO", currency: "USD", price: 740, freight: 147, guarantee: {} },
    { id: "superfos", name: "SUPERFÓS P-14 (MG)", currency: "BRL", price: 958, freight: 0, guarantee: { P: 0.14 } },
    { id: "fosforo14", name: "FOSFORO 14", currency: "BRL", price: 800, freight: 0, guarantee: { P: 0.14 } },
    // N da cama com 50% de aproveitamento (1,8% × 0,5), como no planejamento
    { id: "cama", name: "CAMA FRANGO", currency: "BRL", price: 300, freight: 0, guarantee: { N: 0.009, P: 0.019, K: 0.02 } },
    { id: "casquinha", name: "CASQUINHA ALGODÃO", currency: "BRL", price: 220, freight: 0, guarantee: { N: 0.0113, P: 0.0075, K: 0.0034, Ca: 0.0135, S: 0.0014 } },
    { id: "esterco", name: "ESTERCO", currency: "BRL", price: 0, freight: 0, guarantee: esterco },
  ],
  composts: [
    { id: "sem-superfos", name: "Sem Superfós (composto BE)", operational: op, biological: bio, dose: 5000, items: [
      { material: "ESTERCO", price: 0, share: 0.6, guarantee: esterco },
      { material: "CAMA FRANGO", price: 300, share: 0.2, guarantee: cama },
      { material: "CASQUINHA ALGODÃO", price: 190, share: 0.2, guarantee: casquinha },
    ] },
    { id: "superfos-mosaic", name: "Superfós P14 (Mosaic)", operational: op, biological: bio, dose: 5000, items: [
      { material: "ESTERCO", price: 0, share: 0.6, guarantee: esterco },
      { material: "SUPERFÓS P14", price: 950, share: 0.12, guarantee: { P: 0.095 } },
      { material: "CAMA FRANGO", price: 300, share: 0.13, guarantee: cama },
      { material: "CASQUINHA ALGODÃO", price: 190, share: 0.15, guarantee: casquinha },
    ] },
    { id: "rocha-yara", name: "Rocha fosfática (Yara)", operational: op, biological: bio, dose: 5000, items: [
      { material: "ESTERCO", price: 0, share: 0.5, guarantee: esterco },
      { material: "ROCHA FOSFÁTICA", price: 600, share: 0.3, guarantee: { P: 0.0448 } },
      { material: "CAMA FRANGO", price: 300, share: 0.1, guarantee: cama },
      { material: "CASQUINHA ALGODÃO", price: 190, share: 0.1, guarantee: casquinha },
    ] },
    { id: "pirapo", name: "Formulação Pirapó", operational: op, biological: bio, dose: 5000, items: [
      { material: "ESTERCO", price: 0, share: 0.6, guarantee: { N: 0.0096, P: 0.0146, K: 0.0135 } },
      { material: "SUPERFÓS P14", price: 958, share: 0.12, guarantee: { P: 0.095 } },
      { material: "CAMA FRANGO", price: 350, share: 0.13, guarantee: cama },
      { material: "CASQUINHA ALGODÃO", price: 190, share: 0.15, guarantee: casquinha },
    ] },
    { id: "sem-esterco", name: "Sem uso de esterco", operational: 13.0144, biological: bio, dose: 5000, items: [
      { material: "SUPERFÓS P14", price: 958, share: 0.08, guarantee: { P: 0.14 } },
      { material: "CAMA FRANGO", price: 300, share: 0.7, guarantee: { N: 0.018, P: 0.019, K: 0.028 } },
      { material: "CASQUINHA ALGODÃO", price: 190, share: 0.22, guarantee: casquinha },
    ] },
  ],
  programs: [
    { id: "atual-cama", name: "Atual: cama de frango 2 t no algodão", note: "Planejamento atual. Inclui R$ 65/ha de operação da cama na safrinha.", lines: {
      safra: [{ product: "KCL", dose: 100 }],
      safrinha: [{ product: "MAP 11-52-00", dose: 100 }, { product: "KCL", dose: 240 }, { product: "SULFATO AMONIO", dose: 700 }, { product: "CAMA FRANGO", dose: 2000 }],
    }, extra: { safra: 0, safrinha: 65 } },
    { id: "composto-be", name: "Composto BE 5 t na soja (sem Superfós)", note: "2ª opção da planilha.", lines: {
      safra: [{ product: "KCL", dose: 100 }, { product: `${compostPrefix}Sem Superfós (composto BE)`, dose: 5000 }],
      safrinha: [{ product: "MAP 11-52-00", dose: 100 }, { product: "KCL", dose: 300 }, { product: "SULFATO AMONIO", dose: 750 }],
    }, extra: { safra: 0, safrinha: 0 } },
    { id: "composto-superfos", name: "Composto com Superfós 5 t na soja", note: "1ª opção da planilha.", lines: {
      safra: [{ product: "KCL", dose: 100 }, { product: `${compostPrefix}Superfós P14 (Mosaic)`, dose: 5000 }],
      safrinha: [{ product: "KCL", dose: 300 }, { product: "SULFATO AMONIO", dose: 750 }],
    }, extra: { safra: 0, safrinha: 0 } },
    { id: "mineral", name: "100% mineral", note: "", lines: {
      safra: [{ product: "KCL", dose: 100 }],
      safrinha: [{ product: "MAP 11-52-00", dose: 200 }, { product: "KCL", dose: 300 }, { product: "UREIA", dose: 150 }, { product: "SULFATO AMONIO", dose: 500 }],
    }, extra: { safra: 0, safrinha: 0 } },
  ],
  reference: "atual-cama",
  sources: { N: "UREIA", P: "SSP 21%", K: "KCL", S: "SSP 20%", B: "BORO (ULEXITA)" },
});
