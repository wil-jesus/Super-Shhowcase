import {
  MAX_SELECTED_MUSICIANS,
  removeSelectedMusician,
  SelectedMusician,
  toggleSelectedMusician,
} from "@/lib/selection-store";

function musician(id: string): SelectedMusician {
  return {
    id,
    stageName: id,
    photoUrl: null,
    avgRating: null,
    genres: [],
    priceMin: null,
    distance: null,
  };
}

describe("comparison selection", () => {
  it("caps selection at four while allowing an existing musician to be removed", () => {
    const selected = ["1", "2", "3", "4"].map(musician);
    expect(selected).toHaveLength(MAX_SELECTED_MUSICIANS);
    expect(toggleSelectedMusician(selected, musician("5"))).toEqual({
      selected,
      status: "limit",
    });
    expect(toggleSelectedMusician(selected, musician("2"))).toEqual({
      selected: selected.filter(({ id }) => id !== "2"),
      status: "removed",
    });
  });

  it("removes a musician after a successful presentation request", () => {
    const selected = [musician("1"), musician("2")];
    expect(removeSelectedMusician(selected, "2")).toEqual([musician("1")]);
  });
});
