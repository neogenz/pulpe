import { render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import {
  SettingsRow,
  SettingsSwitchRow,
} from "@/features/account/components/settings-section";

jest.mock("@expo/vector-icons/MaterialCommunityIcons", () => () => null);

function wrap(node: React.ReactNode) {
  return <PaperProvider>{node}</PaperProvider>;
}

it("reads a row's value after its title, so a screen reader hears « Devise, CHF »", async () => {
  const view = await render(
    wrap(<SettingsRow title="Devise" value="CHF" onPress={jest.fn()} />),
  );

  expect(view.getByLabelText("Devise, CHF")).toBeTruthy();
});

it("holds a switch while the change it asked for is in flight", async () => {
  const view = await render(
    wrap(
      <SettingsSwitchRow
        title="Biométrie"
        value={false}
        isDisabled
        onValueChange={jest.fn()}
      />,
    ),
  );

  expect(view.getByLabelText("Biométrie").props.enabled).toBe(false);
});
