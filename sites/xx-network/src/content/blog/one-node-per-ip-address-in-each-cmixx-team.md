---
title: "One node per IP address in each cMixx team"
date: 2026-12-11T01:00:00Z
description: "From 21 December 2026, no two nodes in a cMixx team will share an IP address. What changes, and what it means for node operators."
image: /images/blog/one-node-per-ip-address-in-each-cmixx-team.png
oldPath: /blog/one-node-per-ip-address-in-each-cmixx-team/
---

From Monday 21 December 2026, 01:00 UTC, the scheduling server will put at most one node per IP address in each cMixx team.

## Why

A cMixx round keeps messages private as long as at least one node in its team is honest. Today, teams are drawn at random from the nodes waiting for a round, without regard to where they run. In a sample of about 20,000 rounds this month, 13.6% of teams had two or more nodes on the same IP address, and one team had all five nodes on a single address. Nodes on one address are likely run by the same operator, and a team run by a single operator loses that protection.

## What changes

- Teams are still drawn at random. A draw with two nodes on the same IP address is discarded and drawn again.
- Nodes that share an address take turns: each team includes at most one of them.
- The address that counts is the public IP the scheduling server sees when your node polls. Nodes behind the same NAT share one address. IPv6 addresses count by /64.
- If the waiting nodes ever cover too few addresses to fill a team, the team still forms. Rounds never wait on this rule.
- Gateways aren't affected.

## What it means for node operators

If you run one node per IP address, nothing changes, except that you'll get a slightly larger share of rounds.

If you run several nodes on one address, each of them will get fewer rounds, because only one of them can join each team. In a simulation of the network as it ran in early December, a node on an address with 9 nodes got about 5% fewer rounds, and a node on an address with 13 nodes got about 10% fewer. Points are earned per round, so these nodes will earn fewer points.

We also expect fewer failed rounds. Some nodes that share an address can't reach each other through it, and teams of them fail. Those teams will no longer form.

You don't need to change anything. The scheduling server restarts when the change is switched on, so rounds will pause for a moment.

Questions: support@xx.network
