# Spec Delta

## ADDED Requirements

### Requirement: Editors can choose an audio presentation for embedded video tracks

The content editor SHALL offer a per-track “Display as audio” control for recognized YouTube and Vimeo sources. The optional `audioOnly` setting SHALL default to false, be saved with the track without changing its source or video type, and be preserved when the track is edited. The control SHALL NOT be offered for other source types, and saving a track after changing it to an unsupported source SHALL NOT retain an active audio-only setting. For a content item with exactly one native-audio track, the editor SHALL offer a “Show waveform” control; its optional `waveform` setting SHALL default to false and SHALL be persisted only for native audio. The waveform control SHALL NOT be offered for multi-track playlists.

#### Scenario: Enable audio presentation for an embedded track

- **WHEN** an editor enables “Display as audio” for a YouTube or Vimeo track and saves it
- **THEN** the track retains its original source and video type, and its `audioOnly` setting is saved as true
- **Verified by:** focused media editor serialization tests

#### Scenario: Existing tracks and unsupported sources

- **WHEN** an editor opens a track with no `audioOnly` setting, or changes a marked track to a non-YouTube/Vimeo source
- **THEN** the control is off by default in the first case, is unavailable in the second, and saving does not activate audio-only presentation for the unsupported source
- **Verified by:** focused media editor serialization tests

#### Scenario: Opt into a standalone native waveform

- **WHEN** an editor enables “Show waveform” for the only native-audio track and saves
- **THEN** the track retains `waveform: true`; a track without the setting remains on the default seek bar, and a multi-track playlist offers no waveform control
- **Verified by:** focused media editor serialization tests