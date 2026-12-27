import type { UserSettings as UserSettingsApi } from 'pulpe-shared';

export type {
  UpdateProfile,
  UpdateUserSettings,
  UserProfile,
} from 'pulpe-shared';

/** The keys the schema leaves optional for an older server are always set here. */
export type UserSettings = UserSettingsApi &
  Required<Pick<UserSettingsApi, 'payDayOfMonth' | 'defaultAccountId'>>;
