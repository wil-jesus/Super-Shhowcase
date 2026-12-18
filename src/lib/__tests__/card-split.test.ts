import {
  calculateCardSplit,
  calculateCardSplitWithGatewayFee,
  MERCADOPAGO_GATEWAY_FEE_RATE_PERCENT,
} from "@/lib/card-split";

describe("card-split (prévia do cartão, usada no front e no servidor)", () => {
  it("estima a taxa do gateway em 4,48%", () => {
    expect(MERCADOPAGO_GATEWAY_FEE_RATE_PERCENT).toBe(4.48);
  });

  it("divide R$ 500: gateway R$ 22,40, plataforma R$ 28,66, músico R$ 448,94", () => {
    expect(calculateCardSplit(500)).toEqual({
      gross: 500,
      gatewayFee: 22.4,
      netAfterGateway: 477.6,
      platformShare: 28.66,
      musicianShare: 448.94,
    });
  });

  it("aceita o valor como string (Decimal serializado)", () => {
    expect(calculateCardSplit("500")).toEqual(calculateCardSplit(500));
  });

  it("usa a taxa real do gateway quando informada", () => {
    expect(calculateCardSplitWithGatewayFee(500, 2000)).toEqual({
      gross: 500,
      gatewayFee: 20,
      netAfterGateway: 480,
      platformShare: 28.8,
      musicianShare: 451.2,
    });
  });

  it("rejeita valor zero ou inválido e taxa inválida", () => {
    expect(() => calculateCardSplit(0)).toThrow(RangeError);
    expect(() => calculateCardSplit("abc")).toThrow(RangeError);
    expect(() => calculateCardSplitWithGatewayFee(500, -1)).toThrow(RangeError);
    expect(() => calculateCardSplitWithGatewayFee(500, 50001)).toThrow(RangeError);
  });
});
