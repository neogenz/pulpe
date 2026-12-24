import { followAccounts, type FollowAccountsInput } from "./follow-accounts";
import { updateAsset } from "./net-worth-api";

jest.mock("./net-worth-api", () => ({
  updateAsset: jest.fn(async () => ({})),
}));

const INPUT: FollowAccountsInput = { links: ["a"], unlinks: ["b"] };

beforeEach(() => jest.clearAllMocks());

it("links and unlinks each account (CA9)", async () => {
  await followAccounts(INPUT);

  expect(jest.mocked(updateAsset).mock.calls).toEqual([
    [{ assetId: "a", changes: { inPulpe: true } }],
    [{ assetId: "b", changes: { inPulpe: false } }],
  ]);
});

it("stops at the first refusal", async () => {
  jest.mocked(updateAsset).mockRejectedValueOnce(new Error("refused"));
  await expect(followAccounts(INPUT)).rejects.toThrow("refused");
  expect(updateAsset).toHaveBeenCalledTimes(1);
});
