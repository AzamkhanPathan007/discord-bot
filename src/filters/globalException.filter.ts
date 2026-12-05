import type { ArgumentsHost, ExceptionFilter } from "@nestjs/common";
import { Catch, Logger } from "@nestjs/common";
import { MessageFlags } from "discord.js";

interface RepliableInteraction {
	isRepliable: () => boolean;
	replied?: boolean;
	deferred?: boolean;
	reply: (options: {
		content: string;
		flags: MessageFlags.Ephemeral;
	}) => Promise<unknown>;
	followUp: (options: {
		content: string;
		flags: MessageFlags.Ephemeral;
	}) => Promise<unknown>;
}

function isRepliableInteraction(value: unknown): value is RepliableInteraction {
	if (typeof value !== "object" || value === null) return false;
	const candidate = value as Partial<RepliableInteraction>;
	return (
		typeof candidate.isRepliable === "function" &&
		candidate.isRepliable() &&
		typeof candidate.reply === "function" &&
		typeof candidate.followUp === "function"
	);
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
	private readonly logger = new Logger(GlobalExceptionFilter.name);

	public async catch(exception: unknown, host: ArgumentsHost): Promise<void> {
		if (exception instanceof Error) {
			this.logger.error(
				`Unhandled ${exception.name}: ${exception.message}`,
				exception.stack,
			);
		} else {
			this.logger.error(`Unhandled non-Error exception: ${String(exception)}`);
		}

		const [firstArg] = host.getArgs<unknown[]>();
		if (!isRepliableInteraction(firstArg)) return;

		const payload = {
			content: "Something went wrong while processing that command.",
			flags: MessageFlags.Ephemeral,
		} as const;

		try {
			if (firstArg.replied || firstArg.deferred) {
				await firstArg.followUp(payload);
			} else {
				await firstArg.reply(payload);
			}
		} catch (replyError) {
			this.logger.warn(
				"Failed to send error fallback to Discord Member",
				replyError,
			);
		}
	}
}
