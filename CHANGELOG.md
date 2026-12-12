# Changelog

Changes to the web client. Entries before the repository split (2026-12) were moved here from the harmony monorepo; the libraries and server are in the harmony repository.

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Web: presence at start (`ready` presences and community focus), mentions encoded as `<@fid>`, `<@&role>` and `@everyone`, role, `@everyone` and `/command` suggestions, live pin updates, like the desktop.
- Web: chat client shell (communities, channels, DMs, timeline, composer, members, settings,
  invites) on a mock backend; single-page-app mode; dark and light themes.
