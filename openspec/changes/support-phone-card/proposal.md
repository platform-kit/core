# Proposal

## Why

On a phone the support card above the launcher is nearly the screen's width and stays until closed, so it covers the buttons the page is asking the reader to press. Opening the panel showed a prompt's picture at full width, pushing the choices and the reply box down.

## What Changes

- On a phone (480px wide or less) the card tucks away after a few seconds, or as soon as the reader scrolls, leaving a dot on the launcher. The launcher then opens the panel on what the card said. Tucking away is not putting away: nothing is dismissed.
- A prompt's picture is never shown on a phone, on the card or in the panel.
- Wider screens are unchanged.

## Capabilities

### Modified Capabilities

- `support`: the launcher's card and a prompt's picture on a phone.

## Impact

`modules/support/ui/widget/SupportWidget.vue`, `SupportTeaser.vue`, `SupportPanel.vue`, and the support desk docs.
