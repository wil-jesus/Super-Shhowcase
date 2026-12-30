import { getTokenizationErrorMessage, getPayCardErrorMessage } from "@/lib/card-tokenization";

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

describe("getPayCardErrorMessage", () => {
  it("mapeia o errorCode da rota na mensagem com código", () => {
    expect(getPayCardErrorMessage({ errorCode: "cc_rejected_bad_filled_card_data" })).toBe(
      "Não foi possível pagar com cartão (código: cc_rejected_bad_filled_card_data)"
    );
  });

  it("mapeia o primeiro causeCode na mensagem quando não há errorCode", () => {
    expect(
      getPayCardErrorMessage({
        causeCodes: ["205", "208"],
        fallbackMessage: "Mensagem atual da rota",
      })
    ).toBe("Não foi possível pagar com cartão (código: 205)");
  });

  it("prefere o errorCode ao causeCodes", () => {
    expect(
      getPayCardErrorMessage({ errorCode: "cc_rejected_other_reason", causeCodes: ["205"] })
    ).toBe("Não foi possível pagar com cartão (código: cc_rejected_other_reason)");
  });

  it("mantém a mensagem atual quando não há código", () => {
    expect(
      getPayCardErrorMessage({
        errorCode: null,
        causeCodes: [],
        fallbackMessage: "Não foi possível processar o pagamento com cartão. Tente novamente.",
      })
    ).toBe("Não foi possível processar o pagamento com cartão. Tente novamente.");
  });

  it("usa a mensagem genérica quando não há código nem fallback", () => {
    expect(getPayCardErrorMessage({})).toBe("Não foi possível pagar com cartão. Tente novamente.");
    expect(getPayCardErrorMessage({ errorCode: null, causeCodes: null })).toBe(
      "Não foi possível pagar com cartão. Tente novamente."
    );
  });

  it("ignora códigos vazios e usa o próximo válido", () => {
    expect(getPayCardErrorMessage({ causeCodes: ["", "208"] })).toBe(
      "Não foi possível pagar com cartão (código: 208)"
    );
  });
});
