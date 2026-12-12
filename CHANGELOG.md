# Changelog

Changes to the web client. Entries before the repository split (2026-12) were moved here from the harmony monorepo; the libraries and server are in the harmony repository.

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Web: personas (create, edit, picture, delete; "Join as", "Create as", "Message as", "Show as"; names and pictures per place; a draft DM started as a persona carries it in its first message), Settings, Bots (keys shown once), Settings, Administration (users, signup links, server settings), administrators' login links under Sessions, moving the account, bot `/command` invocation with live `CommandsUpdated`, and the member list following joins and leaves live, like the desktop.
- Web: threads, forum posts (with attachments) and announcements; conversation lanes (threads, pins, extra chats, members; collapse, resize, "Make main"); a DM opened beside the main chat; recent channels and Ctrl+K quick search; back and forward through places, like the desktop.
- Web: presence at start (`ready` presences and community focus), mentions encoded as `<@fid>`, `<@&role>` and `@everyone`, role, `@everyone` and `/command` suggestions, live pin updates, like the desktop.
- Web: chat client shell (communities, channels, DMs, timeline, composer, members, settings,
  invites) on a mock backend; single-page-app mode; dark and light themes.
