const mockGenreFindMany = jest.fn();

jest.mock("@/lib/prisma", () => ({
  prisma: {
    genre: { findMany: (...args: unknown[]) => mockGenreFindMany(...args) },
  },
}));

import { GET } from "@/app/api/genres/route";

describe("GET /api/genres", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("retorna gêneros ordenados", async () => {
    mockGenreFindMany.mockResolvedValue([{ id: "genre-1", name: "Jazz" }]);

    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      data: [{ id: "genre-1", name: "Jazz" }],
    });
    expect(mockGenreFindMany).toHaveBeenCalledWith({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  });

  it("responde 500 quando a consulta do banco falha", async () => {
    mockGenreFindMany.mockRejectedValue(new Error("database unavailable"));
    const logError = jest.spyOn(console, "error").mockImplementation(() => undefined);

    const response = await GET();

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: "Erro interno" });
    expect(logError).toHaveBeenCalledWith(
      "[genres] falha ao carregar gêneros",
      expect.any(Error)
    );
    logError.mockRestore();
  });
});
