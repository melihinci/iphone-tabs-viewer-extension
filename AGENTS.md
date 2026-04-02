# AGENTS.md

Project: Chrome MV3 extension that shows synced iPhone Chrome tabs on desktop.

Tech constraints:
- Vanilla JavaScript
- No framework
- No bundler/build step in v1
- Keep files simple and readable

Important product constraint:
- v1 only lists synced tabs from iPhone and opens them on desktop
- Do not attempt unsupported remote-close behavior for foreign-device tabs

Definition of done:
- Popup shows loading, empty, error, and success states
- iPhone-synced tabs are listed with title and URL
- Refresh button works
- Clicking a row opens the URL on desktop Chrome
- README contains install/test steps
