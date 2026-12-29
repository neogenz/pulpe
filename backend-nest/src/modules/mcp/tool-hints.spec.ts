import { expect, it } from 'bun:test';
import { annotationsOf, type McpTool } from './domain/mcp-tool.entity';
import { TOOLS } from './mcp.module';

const READ = [true, false, true, false];
const REPLACES = [false, true, true, false];
const REPLACES_AGAIN = [false, true, false, false];
const ADDS = [false, false, false, false];

it('announces what each tool can do to the data of the user', () => {
  const hints = TOOLS.map((toolClass) => {
    const tool = new (toolClass as unknown as new () => McpTool)();
    return [tool.name, Object.values(annotationsOf(tool))];
  });

  // readOnly, destructive, idempotent, openWorld
  expect(Object.fromEntries(hints)).toEqual({
    get_current_month: READ,
    get_month: READ,
    list_months: READ,
    search_movements: READ,
    list_savings_goals: READ,
    get_savings_goal_outlook: READ,
    list_templates: READ,
    list_tags: READ,
    get_template: READ,
    add_movement: ADDS,
    add_forecast: ADDS,
    create_month_from_template: ADDS,
    create_tag: ADDS,
    duplicate_template: ADDS,
    update_movement: REPLACES,
    delete_movement: REPLACES,
    update_forecast: REPLACES,
    rename_tag: REPLACES,
    delete_tag: REPLACES,
    tag_items: REPLACES,
    update_template: REPLACES,
    delete_template: REPLACES,
    spread_expense: REPLACES_AGAIN,
    delete_month: REPLACES_AGAIN,
    toggle_check: REPLACES_AGAIN,
    create_template: REPLACES_AGAIN,
    edit_template_lines: REPLACES_AGAIN,
    adjust_over_months: REPLACES_AGAIN,
  });
});
