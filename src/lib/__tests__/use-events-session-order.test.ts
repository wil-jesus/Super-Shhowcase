jest.mock("swr", () => ({
  __esModule: true,
  default: jest.fn(),
}));

import useSWR from "swr";
import { useEvents } from "@/lib/hooks/use-events";

const mockUseSWR = useSWR as jest.Mock;

describe("useEvents session ordering", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("waits for the session before requesting events", () => {
    mockUseSWR
      .mockReturnValueOnce({ data: undefined, error: undefined, isLoading: true })
      .mockReturnValueOnce({ data: undefined, error: undefined, isLoading: false });

    useEvents(1, 3);

    expect(mockUseSWR.mock.calls.map(([key]) => key)).toEqual([
      "/api/auth/me",
      null,
    ]);

    mockUseSWR
      .mockReturnValueOnce({
        data: { authenticated: true, user: { role: "ADMIN" } },
        error: undefined,
        isLoading: false,
      })
      .mockReturnValueOnce({ data: undefined, error: undefined, isLoading: true });

    useEvents(1, 3);

    expect(mockUseSWR.mock.calls[3][0]).toBe("/api/events?page=1&limit=3");
  });
});
