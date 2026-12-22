import { getTokenizationErrorMessage } from "@/lib/card-tokenization";

describe("getTokenizationErrorMessage", () => {
  it("extrai código e descrição da primeira causa", () => {
    const error = {
      cause: [{ code: "205", description: "Parâmetro cardNumber inválido" }],
    };
    expect(getTokenizationErrorMessage(error)).toBe(
      "Não foi possível validar o cartão (código 205). Confira os dados do cartão. Parâmetro cardNumber inválido"
    );
  });

  it("extrai o código da rejeição do mp.fields.createCardToken (Core Methods)", () => {
    // A rejeição dos campos seguros tem o mesmo formato `{ cause: [...] }`
    // da tokenização antiga; o que muda é a origem (campo seguro, não o
    // número digitado num input comum).
    const error = {
      cause: [{ code: "208", description: "Card number invalid" }],
    };
    expect(getTokenizationErrorMessage(error)).toBe(
      "Não foi possível validar o cartão (código 208). Confira os dados do cartão. Card number invalid"
    );
  });

  it("usa só o código quando não há descrição", () => {
    const error = { cause: [{ code: "205" }] };
    expect(getTokenizationErrorMessage(error)).toBe(
      "Não foi possível validar o cartão (código 205). Confira os dados do cartão."
    );
  });

  it("usa só a descrição quando não há código", () => {
    const error = { cause: [{ description: "Cartão inválido" }] };
    expect(getTokenizationErrorMessage(error)).toBe(
      "Não foi possível validar o cartão. Confira os dados do cartão. Cartão inválido"
    );
  });

  it("retorna null para um Error comum (sem cause)", () => {
    expect(getTokenizationErrorMessage(new Error("falhou"))).toBeNull();
  });

  it("retorna null quando cause não é um array com código ou descrição", () => {
    expect(getTokenizationErrorMessage({ cause: [] })).toBeNull();
    expect(getTokenizationErrorMessage({})).toBeNull();
    expect(getTokenizationErrorMessage(null)).toBeNull();
  });
});
