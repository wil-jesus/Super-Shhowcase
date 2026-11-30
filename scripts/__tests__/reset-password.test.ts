const mockFindUnique = jest.fn();
const mockUpdate = jest.fn();
const mockDisconnect = jest.fn();
const mockHash = jest.fn();
const mockPrisma = {
  user: {
    findUnique: (...args: unknown[]) => mockFindUnique(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
  },
  $disconnect: (...args: unknown[]) => mockDisconnect(...args),
};

jest.mock("@prisma/client", () => ({
  PrismaClient: jest.fn(() => mockPrisma),
}));
jest.mock("bcryptjs", () => ({
  hash: (...args: unknown[]) => mockHash(...args),
}));

const { resetPassword } = require("../reset-password.cjs") as {
  resetPassword: (targetEmail: string | undefined, newPassword: string | undefined) => Promise<string>;
};

describe("resetPassword", () => {
  beforeEach(() => {
    mockFindUnique.mockReset();
    mockUpdate.mockReset();
    mockDisconnect.mockReset();
    mockHash.mockReset();
    mockHash.mockResolvedValue("mock-hash");
  });

  it("não atualiza quando a conta não existe", async () => {
    mockFindUnique.mockResolvedValue(null);

    await expect(resetPassword("target", String.fromCharCode(120).repeat(12))).rejects.toThrow(
      "Conta não encontrada.",
    );

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockHash).not.toHaveBeenCalled();
  });

  it("recusa senha com menos de 12 caracteres", async () => {
    await expect(resetPassword("target", String.fromCharCode(120).repeat(11))).rejects.toThrow(
      "NEW_PASSWORD deve ter no mínimo 12 caracteres.",
    );

    expect(mockFindUnique).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("atualiza somente passwordHash", async () => {
    const newPassword = String.fromCharCode(120).repeat(12);
    mockFindUnique.mockResolvedValue({ id: "user-id", role: "ADMIN" });

    await expect(resetPassword("target", newPassword)).resolves.toBe("ADMIN");

    expect(mockHash).toHaveBeenCalledWith(newPassword, 12);
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: "user-id" },
      data: { passwordHash: "mock-hash" },
    });
    expect(Object.keys(mockUpdate.mock.calls[0][0].data)).toEqual(["passwordHash"]);
  });
});
