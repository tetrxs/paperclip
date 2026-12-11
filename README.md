# Paperclip, Webscale Media edition

This is a fork of [Paperclip](https://github.com/paperclipai/paperclip), the open-source app for managing teams of AI agents, maintained by Webscale Media (Hans Vincent Trommer) for our own self-hosted instance.

**This is not an official Paperclip release.** It is not affiliated with or endorsed by Paperclip AI. For the real project, its documentation, releases and support, go to [paperclipai/paperclip](https://github.com/paperclipai/paperclip). The original README is in [`README.upstream.md`](README.upstream.md).

## Why this fork exists

We run Paperclip around the clock for software work, content and day-to-day operations. While working with it we found a few bugs and some things we wanted to work differently. This fork holds those changes, so we can use them now, test them properly and keep them in one place.

To be open about how this is made: the changes in this fork are written together with Claude (Anthropic's AI model, used through Claude Code). We describe what we see, Claude finds the cause, writes the change and its tests, and we review, test on a separate lab instance and decide what goes live. Each commit says so in a `Co-Authored-By` line.

## What is different

Base: Paperclip `2026.1207.0`. Branch: `webscale/2026.1207`. Full list with code locations: [`webscale/CHANGES.md`](webscale/CHANGES.md).

**Fixes**
- After an agent hands its own issue to the next participant, the next owner's wake is no longer lost.
- Every `agents.invoke` call from a plugin gets its own run, so no prompt is lost. Proposed upstream as [paperclipai/paperclip#24518](https://github.com/paperclipai/paperclip/pull/24518).

**Features**
- File changes and commands appear directly in the task chat: a diff for every edited file (also for files changed by a shell command) and a command card with output and exit code.
- Task lists open as a Kanban board by default; your own choice is remembered.
- Maintenance mode: hold new runs while running ones finish, with a switch in the instance settings and a banner that tells you when it is safe to restart.
- Agents mentioned in a comment answer: a mentioned agent gets its own run and replies in the issue, with limits that stop agents from waking each other without end.

**Planned** (see [`webscale/docs/ideen.md`](webscale/docs/ideen.md), in German): live agent status on board cards, agent colours, results and costs on cards, notifications, a control room view, and two larger pieces: freezing all work safely for a restart, and agents that report back and talk to people and to each other on their own.

## Working with upstream

Fixes that help everyone go back to Paperclip as pull requests. When a new Paperclip version comes out, we move our commits onto it, run the tests and build again. The more of our work lands upstream, the smaller this fork gets.

## Using it

This fork follows Paperclip's setup ([`README.upstream.md`](README.upstream.md), [`doc/DEVELOPING.md`](doc/DEVELOPING.md)). How we build and deploy our changes onto an installed Paperclip: [`webscale/ops/README.md`](webscale/ops/README.md).

There is no support for this fork. Use it at your own risk.

## License

Paperclip is released under the [MIT License](LICENSE), Copyright (c) 2025 Paperclip AI. This fork keeps that license and notice unchanged. Our own changes are released under the same MIT License, Copyright (c) 2026 Webscale Media (Hans Vincent Trommer).

"Paperclip" and its logos belong to Paperclip AI. They are used here only to say what this fork is based on.
