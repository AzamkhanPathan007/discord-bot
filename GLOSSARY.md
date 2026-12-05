# Discord Bot

A Discord bot built with NestJS and Necord for interactive guild commands and activity auditing.

## Language

**Discord Member**:
A Discord user who interacts with the bot in a guild or channel.
_Avoid_: Player, user, account

**RPS Match**:
A timed Rock, Paper, Scissors selection started by a **Discord Member** via `/roll` and restricted to that same **Discord Member**.
_Avoid_: Roll Round, game, session

**User Audit**:
A record associating a **Discord Member** with an **RPS Match**.
_Avoid_: Audit log, activity log, user record
