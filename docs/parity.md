<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->

# Feature parity with the desktop client

The web client has every feature of the desktop client (`harmony-desktop`), which is the reference: each
row ports the desktop's behaviour (its `app/*.rs` update logic, `view*` screens and tests), it is not
designed anew. One row per method of the desktop's `Backend` trait (`crates/harmony-desktop/src/backend.rs`)
and per screen or dialog. Status: **done**, **partial** (what is missing in the note), **todo**, or
**exempt** (a browser cannot do it; the reason is given).

In the web app the backend is `WasmBackend` (`src/lib/backend/wasm.ts`) on `harmony-wasm`'s `ChatClient`, the
same Rust client library the desktop uses. A row that needs a method `harmony-wasm` does not expose yet
needs that method added there first (one `chat_methods!` entry in the harmony repository).

## Sign-in, sessions and devices

| Feature | Desktop reference | Web | Note |
|---|---|---|---|
| Server to sign in to | `default_server`, `view/login.rs` | exempt | The app is served by the home server; it signs in there (the redirect URI must be the server's own origin). |
| Profiles in the window title | `profile_name` | exempt | One account per browser profile; a second account uses another browser profile. |
| Session state at start | `login_status` | done | Session kept in the encrypted IndexedDB store (`WebKeyStore`). |
| Sign in | `start_login`, `app/login.rs` | done | Redirect to `/.p2/core/v1/auth/authorize` and back to `/auth/callback`, not the loopback login (exempt: a page cannot listen on a port). |
| Enrolment (key and ID-Cert) | `start_login` | done | `SignedIn.enroll()` on the way back. |
| Sign out | `logout` | done | Revokes the session on the server (`ChatClient.logout`), then forgets it here; offline, it only forgets it. |
| Sessions list, revoke | `list_sessions`, `revoke_session`, `view/settings.rs` | done | Settings, Sessions (`logic` in `AppState`): "This device", "active now" / "N minutes ago". e2e: list and revoke another session. |
| Sign out other devices | `revoke_other_sessions` | done | Confirmation dialog with the desktop's wording, then the step-up popup (`revokeOtherSessions`). |
| Security info | `security_info` | done | Settings, Key backup: the backup, then the services list (`securityInfo`). Personas are not offered (see below). |
| Sign in with a code from another device | `open_signin_code` | done | The desktop pastes a one-time link into its login screen; on the web the login page has "Sign in with a one-time code or link", which opens the link in a new tab (`openSignInCode`), and the pairing secret in its fragment is proven after the sign-in. Not run in e2e: the link must be minted and opened on Pocket ID's own page, which has no headless route. Unit-tested in `wasm.spec.ts`. |
| Sign in with another device (device flow) | `start_device_sign_in`, `finish_device_sign_in`, `cancel_device_sign_in` | done | Login page: code and QR, waiting, Try again, Back (`logic/sign-in.ts`, tests ported from `automation.rs`). Refused and expired are told apart by the error names `SignInRefused` / `SignInExpired`. e2e: approved from Settings. |
| Approve another device's code | `preview_sign_in`, `approve_sign_in`, `deny_sign_in` | done | Settings, Approve a sign-in: look, Approve (step-up popup) or Refuse, with the desktop's warning. e2e. |
| New-device link (QR) | `new_device_link`, `cancel_new_device_link` | done | Settings, My account, Add another device: warning first, code, QR (SVG from core's `qrCode`), Copy link (warns), Cancel the code. `logic/account.ts`, tests ported from `account.rs`. The link carries the pairing secret in its fragment. |
| Administrators' login links | `admin_login_links` | todo | |

## Device approval and key backup (harmony-chat §4.2.7, §4.9)

| Feature | Desktop reference | Web | Note |
|---|---|---|---|
| This device's approval | `approval`, `approval.rs` | done | `src/lib/logic/approval.ts`, tests ported from `approval.rs`. |
| Waiting screen | `view_approval::waiting` | done | `WaitingScreen.svelte`; also offers the backup's passkey (web addition, F1c). |
| New-sign-in notices | `waiting_sign_ins`, `view_approval::banner` | done | `ApprovalBanner.svelte`. |
| Compare codes | `start_verification` | done | |
| Approve a device (step-up) | `approve_device` | done | Step-up in a popup (a redirect would lose the compared code in memory). |
| "This wasn't me" | `reject_sign_in` | done | |
| Approve with the recovery code | `approve_with_recovery_code` | done | |
| Approve with a passkey (PRF) | — (web: F1c `approveWithPasskey`) | done | `webAuthnPrfProvider`. |
| Start fresh | `start_fresh` | done | Sensitive action, step-up popup. |
| Recovery code | `create_recovery_code` | done | Settings, Key backup (`KeyBackup.svelte`); shown once. Backs up the keys after. |
| Restore the backup on an approved device | `restore_from_recovery_code` | done | With the recovery code or a passkey (`restoreWithPasskey`), when this device lacks the backup's key. |
| Add a passkey to the backup, back up keys | — (web: `addPasskey`, `backUpKeys`) | done | Settings, Key backup: "Add a passkey", "Back up now". e2e: restored with the passkey on Chromium's virtual authenticator (PRF). |
| Ways to open the backup, remove one | — (web: `vaultWrappers`, `removeVaultWrapper`) | done | Settings, Key backup. |
| Delete the key backup | `delete_key_backup` | done | Settings, Key backup: "Delete the key backup", confirmation, step-up popup (`deleteBackup`). |

## Account and administration

| Feature | Desktop reference | Web | Note |
|---|---|---|---|
| Account info, name and email | `account_info`, `update_profile`, `view/dialog/account.rs` | done | Settings, My account: name and email form ("Saved." / "Not saved: ..."), username. |
| Passkeys | `remove_my_passkey`, `manage_passkeys` | done | Listed, Remove (asks twice; the step-up popup); "Add or rename passkeys" opens the identity provider (`loginLink`) in a new tab, as the row said it would. |
| Data export, delete account | `export_my_data`, `delete_my_account` | done | Export downloads the archive after the step-up popup; Delete asks twice, then signs out. e2e: export, and delete only up to its second prompt (it would end the test user). |
| Move account | `start_account_move`, `finish_account_move` | todo | |
| Server administration (users, links, settings) | `admin_*` | todo | |
| Bots and keys | `bots`, `create_bot`, `delete_bot`, `add_bot_key`, `delete_bot_key`, `view_automation.rs` | todo | |
| Open a link in the browser | `open_url` | exempt | The page is the browser: links open natively. |

## Profiles, personas, status

| Feature | Desktop reference | Web | Note |
|---|---|---|---|
| Profile page | `profile_of`, `view_profile.rs` | done | `ProfileDialog.svelte`: banner, avatar, name, status line, bio, server, joined/created, roles, communities in common (link), Message. Opened from the member list, author names and "My profile". The bio is Markdown. e2e. |
| Own profile, bio, avatar, banner | `my_profile`, `set_bio`, `set_avatar`, `set_banner` | done | Settings, My account: Change avatar, Change banner (PNG/JPEG/WebP up to 2 MB, `logic/profile.ts`), Edit bio. e2e: bio and avatar seen by the other user. |
| Personas | `personas`, `create_persona`, `delete_persona`, `edit_persona`, `set_persona_picture`, `set_community_persona`, `set_dm_persona`, `join_invite_as`, `create_community_as`, `open_dm_as`, `view/dialog/persona.rs` | todo | |
| Status and activity | `load_status`, `set_status`, `view_status.rs` | done | `StatusDialog.svelte` (`logic/status.ts`, `status-dialog.ts`; tests ported from `status.rs`, `app/status.rs`): shown under names in the member list and user panel, live. Emoji: the shared picker. e2e. |
| Presence | `set_presence`, `focus`, `apply_ready` | done | Setting it and live `presence` events work. At start the `ready` dispatch's presences are applied and the community in view is focused (`focus`, again after a reconnect), so the server sends who of its members is online, like the desktop. |
| Pictures | `load_image` | done | Avatars (member list, messages, DMs, own panel), community icons on the rail and the banner above the channel list; letters until loaded or when there is none (`logic/pictures.ts`). |

## Communities and channels

| Feature | Desktop reference | Web | Note |
|---|---|---|---|
| Community rail | `list_communities`, `view/rail.rs` | done | |
| Rail arrangement, folders | `load_rail`, `save_rail`, `rail.rs` | done | Folders in the rail (`logic/rail.svelte.ts`, tests ported from `rail.rs`; `backend/wasm-spaces.ts`, tests from `real/rail.rs`): drag a community onto another to make a folder, onto a folder or a member to put it in, a folder onto anything to move it, the empty space below to take a community out; the context menu (right click or Shift+F10) has Notifications..., New folder, Add to, Remove from folder, Rename..., colours, Move up/down and Dissolve folder. Stored in the home server's space list (`listSpaces`/`putSpace`/`deleteSpace` in harmony-wasm), arrangements from other devices arrive live (`spacesUpdated`, shown 250 ms after the last change). An open folder shows its communities in a column under it (the desktop's extra column does not fit the 72 px rail); Esc closes it. e2e: a folder named and surviving a reload. |
| Channel list with categories | `community_detail`, `view/navigation.rs` | done | `toStructure` follows `map::categories` (voice left out). |
| Pinned channels | `load_pinned_channels`, `save_pinned_channels` | done | "Pinned" section above the channels (`logic/pins.ts`, tests ported from `pins.rs`): "Pin to top" / "Unpin" in a channel's menu (for everyone), Move up/down inside the section. Saved on the community's space (`pinned`), live from other devices. e2e: pinned, unpinned, a reload. |
| Member list | `community_detail`, `view/members.rs` | done | `listMembers` added to harmony-wasm; names, roles and presence (see Presence). |
| Create a community | `create_community` | done | |
| Create on another server, creation check | `create_community_on`, `creation_check` | done | `CreateCommunityForm` (`logic/creation.svelte.ts`, tests ported from `account.rs`): "On my server" / "Another server" with Check, the refusal text, "This server accepts it." and the hosting notice that is always shown. The home server is asked when the dialog opens. Not run in e2e against a second server (the stack has one); the home path and the notice are. |
| Community settings, icon, banner, delete | `update_community`, `set_community_icon`, `set_community_banner`, `delete_community`, `view/dialog/community.rs` | done | Settings button in the sidebar header (`ManageDialogs.svelte`): name, description and icon (PNG/JPEG/WebP up to 2 MB) for `manageCommunity`, and "Change the banner..." that opens the banner dialog, as on the desktop; read-only text otherwise; Danger zone with the typed-name delete for the owner. e2e: description, icon, banner, delete. |
| Create, rename, delete channels and categories | `create_channel`, `create_channel_kind`, `create_category`, `rename_channel`, `delete_channel` | done | New channel (Text, Announcement, Forum, topic, category), New category, per-channel and per-category menus ("..." button and right click) with Rename and Delete and the desktop's confirmation text; all for `manageChannels`. e2e. |
| Channel order | `set_channel_layout`, `chanlayout.rs` | done | `logic/chanlayout.ts`, tests ported from `chanlayout.rs`: Move up/down, Move to, Move out of its category, and HTML5 drag and drop (the pointer-threshold `ChanDrag` is not ported). The order is shown at once, then sent (`setChannelLayout`). e2e: menu and mouse drag. |
| Channel permissions | `channel_perms`, `set_channel_perms`, `view_chanperms.rs` | done | `ChanPermsEditor` (`logic/chanperms.svelte.ts`, tests ported from `chanperms.rs` and `app/chanperms.rs`) and `ChanPermsDialog.svelte`: synced with category, private channel, who can see it, Advanced allow/inherit/deny per permission. Menu item only with `manageRoles`. e2e: private channel, then a role let in. |
| Invites | `create_invite`, `accept_invite`, `preview_invite`, `join_invite` | done | Community invites; the preview is the server's public endpoint. A full load of an invite link opens the app; signed out, the sign-in page links to the server's signup page (`/invite/<code>/signup`). |
| Roles | `roles`, `create_role`, `save_role`, `delete_role`, `move_roles`, `set_member_roles`, `view_roles.rs` | done | `logic/roles.svelte.ts` (tests ported from `roles.rs`) with `RolesTab.svelte` in the Moderate dialog (`ModerateDialog.svelte`, only the Roles tab so far) and the "Manage roles" checklist on a profile (`ProfileDialog.svelte`). Create, edit (draft, Save, Discard), colour, move, delete with a second click, assign. e2e: a role with Manage channels given to Bob changes his buttons. |
| Moderation | `report_message`, `audit_log`, `list_reports`, `act_on_report`, `moderate_member`, `set_slowmode`, `content_rules`, `set_content_rules`, `view_moderation.rs` | done | Moderate button (`anyPerms`) opens `ModerateDialog.svelte`: tabs by permission, as the desktop: Reports (select, only open, Dismiss, Mark dealt with, Delete message, Time out 1 h, Kick, Ban), Audit log (older entries), Auto-moderation (rules with the desktop's checks, saved encrypted), Slow mode (0 to 21600), Roles, Emoji & stickers, Webhooks (`logic/modtabs.svelte.ts`, tests ported from `moderation.rs`). Report a message: "Report message" in the toolbar of others' messages, reasons as the desktop (`ModDialogs.svelte`). Members with `manageMessages` can delete others' messages. Content rules: `blockingRule` / `flaggingRule` in harmony-wasm, `ContentGuard` (`backend/wasm-rules.ts`): a blocked message is refused with the rule's name, a moderator's app reports matches (`reportAutomodMatch`), rules cached per channel for a minute. e2e: rule blocks Bob, slow mode enforced on Bob, a report acted on, audit log. |
| Custom emoji and stickers | `create_emoji`, `rename_emoji`, `delete_emoji`, `create_sticker`, `update_sticker`, `delete_sticker`, `send_sticker`, `view_expressions.rs` | done | Now a tab "Emoji & stickers" of the Moderate screen (`ExpressionsTab.svelte`, for those with MANAGE_EXPRESSIONS), as on the desktop: add, rename, delete with the desktop's limits and wording (`logic/expressions.ts`, `AppState`). Stickers are sent from the picker's Stickers tab. New harmony-wasm methods `listEmoji`, `createEmoji`, ... and `sticker` in drafts and bodies. The host's live emoji events reload the lists. e2e. |
| Webhooks | `create_webhook`, `rename_webhook`, `delete_webhook`, `view_integrations.rs` | done | Webhooks tab (`ModHooks.svelte`, `HooksTab`): channel, name, optional https picture; the link is shown once with Copy; rename, delete after a question. The core's webhook events are mapped (`webhooksChanged`), so the list follows other moderators live. e2e: created, a post through the link shows in the channel, renamed, deleted. |
| Notifications | `load_notification_settings`, `set_notifications`, `view_notif.rs` | done | Per community (rail menu) and channel or DM (channel menu) "Notifications...": All messages, Mentions only, Nothing, Default, mutes of 15 min to "until I unmute" (`logic/notif.svelte.ts`, tests ported from `notif.rs`); a muted or silenced channel hides its unread count on the channel, the rail and the DM list, mentions stay (`AppState.unreadFor`); changes from other devices arrive live (`notificationSettingsUpdated`). **Browser notifications** (the web's equivalent): the Notification API, asked for with a button in Settings (a click), shown for messages that arrive while the conversation is not open in a focused tab, never for own messages, muted scopes or level `none`, for `mentions` only on a mention (`logic/notify.ts`); a click opens the conversation. Push notifications while the tab is closed are NOT done here: they come with the mobile/PWA step. e2e: a muted channel does not badge, unmuting brings it back (the Notification API itself is not asserted). |

## Direct messages

| Feature | Desktop reference | Web | Note |
|---|---|---|---|
| DM list | `list_dms`, `view/navigation.rs` | done | |
| Open a DM (from the member list) | `open_dm` | done | A DM with someone new is a draft (`logic/dm-draft.ts`, `app/composer.rs`): the profile "Message" and the user menu open `/channels/@me/draft:<fid>`; the first message starts it as a message request (`startDm`, `findDm` in harmony-wasm) and the page moves to the DM; no attachments until they accept. The web has no lanes until F2g, so the DM opens in the main view (the desktop's "open beside" comes with the lanes). e2e. |
| Message requests | `list_dm_requests`, `accept_dm_request`, `view/dialog/dm.rs` | done | Dialog with the first message ("Unverified until you accept"), Accept, Ignore / Stop ignoring, Block, Block and report (`PrefsDialogs.svelte`). e2e. |
| Ignore, block, report a request | `ignore_dm_request`, `block_dm_request` | done | `ignoreDmRequest`, `blockDmRequest` (report) in harmony-wasm; the request list is read again after each. e2e: one ignored, one blocked and reported. |
| Who can message me | `dm_privacy`, `set_dm_from`, `set_community_dms` | done | Settings > Direct messages > "Who can message me": only people I accepted / people who share a community / anyone, and a checkbox per community (`dmSettings`, `setDmFrom`, `setCommunityDms`). e2e: the setting changes and is kept; a stranger's first message arrives as a request. |
| Personal invite links | `create_dm_invite`, `list_dm_invites`, `revoke_dm_invite` | done | Settings > "Invite to DM": New link, Copy, Revoke, uses (`createDmInvite`, `listDmInvites`, `revokeInvite`, `acceptDmInvite`); opening the link (`/invite/<code>`) shows "invites you to chat" and starts a DM at once, no request. e2e: Dave uses a link, Alice revokes it, and the link is gone for Carol. |

## Messages

| Feature | Desktop reference | Web | Note |
|---|---|---|---|
| Timeline with history | `load_messages`, `view/timeline.rs` | done | Pages back; unreadable messages say so (`map::content`). |
| Jump to a message | `messages_around` | done | `app.jumpTo`: a message not loaded is loaded with the page around it (pins panel, reply references); "Jump to the latest messages" returns. |
| Send text | `send_message`, `view/composer.rs` | done | `@name` is sent as `<@fid>` / `<@&role>` with the mention list, code left alone (`logic/mentions.ts`, tests ported); `<@fid>` shows as `@Name` in messages and when editing; mention badges count `<@me>`, `@everyone` and roles the user has. Sending a bot command as a command (not as text) is todo. |
| Live events: new, edited, deleted, decrypted | `events`, `real/live.rs` | done | |
| Edit, delete | `edit_message`, `delete_message` | done | "Delete message?" confirmation; Shift+click on Delete skips it (tip in the dialog). |
| Reactions | `set_reaction`, `reaction_users` | done | Counts and own reaction from the server; who reacted on hover (title), asked once. |
| Attachments | `upload_attachment`, `download_attachment`, `view/attachments.rs`, `view/dialog/viewer.rs` | done | Limits (10 files, 25 MB), previews of images up to 8 MB (4 at a time; "Show" for larger), viewer, Save through the browser's download. |
| Pins | `pins`, `set_pinned`, `pins.rs` | done | The desktop updates pins live (`PinAdded`/`PinRemoved` become `PinsChanged`): the web client reloads the channel's pins on a `pinsChanged` event too. Pin/Unpin in the message menu, pin mark, "Pinned messages" panel with Jump and Unpin. Pinned channels (`pins.rs`) are the Pinned channels row. |
| Typing | `send_typing`, `focus` | done | Sent (throttled) while typing; shown from `typing` events. `focus` is not sent. |
| Read state, unread badges | `mark_read`, `receipts.rs` | done | A channel with a newer message than the last read counts as one unread (`map::counts`); mentions from the server; another device's reading clears it live. |
| Read receipts | `load_read_receipts`, `receipt_settings`, `set_receipts`, `set_dm_receipts`, `view_receipts.rs` | done | Avatars of who read up to a message under it (channels show 5 and "+N", DMs everyone), a button with the full list "Read up to here", the Settings switch "Let others see how far I have read" and a per-DM button "Read receipts: on/off (this chat)" (`logic/receipts.svelte.ts`, tests ported from `receipts.rs`; `readPositions`, `readReceiptPrefs`, `setReadReceipts`, `setDmReadReceipts` and the live `readReceipt` event in harmony-wasm). Thread receipts come with F2g. e2e: seen by the sender, taken away when the DM stops sharing. |
| Threads, forums, announcements | `threads`, `start_thread`, `create_forum_post`, `thread_messages`, `send_thread_message`, `update_thread`, `delete_thread`, `thread_read_positions`, `mark_thread_read`, `view_threads.rs` | todo | |
| Conversation lanes | `lanes.rs`, `view_lanes.rs` | todo | Where the screen is wide enough. |
| Markdown in messages and the bio | `markdown_to_json` (`parseMarkdown`), `mdview.rs`, `view_profile.rs`, spec §2.11.1 | done | `Markdown.svelte` renders the core's AST as elements (never HTML; http/https links only, with the target shown; spoilers; mention, role, channel chips; custom emoji as pictures; emoji-only messages big), `logic/markdown.ts`. Used in messages, pins and the bio. Not ported: syntax colouring of code blocks (no new dependencies). e2e (bold, code). |
| Emoji picker with search and custom emoji | `expressions.rs`, `view_expressions.rs`, `picker.rs`, `emoji_data.rs`, `emoji_usage.rs` | done | One `EmojiPicker.svelte` for the composer, reactions and the status dialog: search, Frequently used (`logic/emoji-usage.ts`, per account on this device), the community's emoji, Unicode emoji, Stickers tab. The Unicode list is generated from the desktop's `emoji_data.rs` by `scripts/gen-emoji-data.mjs` (`logic/emoji-data.ts`). Quick reactions are the user's top three. e2e: reaction by search. |
| Custom emoji and stickers in messages | `richtext.rs`, `expressions.rs`, `view/timeline.rs` | done | Custom emoji as pictures in text, reactions and the status; `:name:` is expanded to a token when sending; stickers are drawn and sent. Unicode emoji use the browser's font (the desktop's emoji tokenizer is exempt). e2e. |
| Emoji autocomplete (`:name`) | `compose_keys.rs`, `richtext::emoji_query`, `expressions::unicode_label` | done | `:` plus 2 to 32 name characters at a word start (not `10:30`, URLs) opens the suggestion list in the composer: the community's custom emoji first, then Unicode, at most 8; none custom in DMs. Enter or Tab pick, arrows move (wrapping), Esc closes, click picks; the pick replaces `:query`, no trailing space. Rows show unique names (`logic/expressions.ts` `unicodeLabel`; the generated data has the desktop's `face` keyword on 😛). Tests ported; e2e: custom by Enter, built-in by click. |
| Recent channels and quick search | `recent.rs`, `navigation.rs` | todo | The desktop's empty quick search lists the channels and DMs opened last (per profile, on the device). |
| Back and forward through places | `navhistory.rs` | todo | Up to 50 places, like a browser (the web could use the browser's own history). |
| User menu on a user (mod actions) | `usermenu.rs`, `view_usermenu.rs` | done | Right-click on a member or an author name (`ModDialogs.svelte`, `logic/usermenu.ts`, tests ported from `usermenu.rs`): Profile, Message, Mention, and by permission and rank Roles..., Time out 10 min / 1 hour / 1 day / 1 week, Kick, Ban, each with a confirmation and an optional reason; a note after. e2e: a timeout from the menu, Bob's menu on Alice has no mod lines. |
| Extra chat lanes | `view_extras.rs`, `extras.rs` | todo | Another conversation beside the main chat (see Conversation lanes). |

## Settings and app

| Feature | Desktop reference | Web | Note |
|---|---|---|---|
| Settings screen | `view/settings.rs` | done | Sections in the desktop's order: Account, Sessions, Security (key backup), Appearance, Approve a sign-in. Bots and Administration come with F2h. |
| Theme | `theme.rs` | done | |
| Keyboard shortcuts in the composer | `compose_keys.rs` | done | Enter / Shift+Enter, Ctrl/Cmd+B/I/E (`logic/compose-keys.ts`, tests ported), Escape, `@name` suggestions (people, roles, `@everyone` where allowed) and `/command` suggestions (bots' commands, `command_candidates_in`) with Enter/Tab/arrows. Ctrl+Backspace/Delete: the browser's textarea already deletes a word, or only the selection when text is selected, which is what the desktop does, so nothing is added. |
