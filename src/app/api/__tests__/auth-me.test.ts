const mockGetServerSession = jest.fn();

jest.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}));
jest.mock("@/lib/auth", () => ({ authOptions: {} }));

import { GET } from "@/app/api/auth/me/route";

describe("GET /api/auth/me", () => {
  it("exposes authenticated state, role, and musician verification", async () => {
    mockGetServerSession.mockResolvedValue({
      authenticated: true,
      user: {
        id: "user-1",
        role: "MUSICIAN",
        status: "ACTIVE",
        musicianVerified: true,
      },
    });

    const response = await GET();
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload).toEqual({
      authenticated: true,
      user: {
        id: "user-1",
        role: "MUSICIAN",
        status: "ACTIVE",
        musicianVerified: true,
      },
    });
  });

  it("marks unauthenticated responses explicitly", async () => {
    mockGetServerSession.mockResolvedValue(null);

    const response = await GET();
    const payload = await response.json();

    expect(response.status).toBe(401);
    expect(payload.authenticated).toBe(false);
  });
});
