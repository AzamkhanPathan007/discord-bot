import { Injectable, Logger } from "@nestjs/common";
import type { ContextOf } from "necord";
import { Context, On, Once } from "necord";

@Injectable()
export class AppService {
	private readonly logger = new Logger(AppService.name);

	@Once("clientReady")
	public onReady(@Context() context: ContextOf<"clientReady">) {
		const [client] = context;
		this.logger.log(`Bot logged in as ${client.user.username}`);
	}

	@On("warn")
	public onWarn(@Context() context: ContextOf<"warn">) {
		const [message] = context;
		this.logger.warn(message);
	}

	@On("error")
	public onError(@Context() context: ContextOf<"error">) {
		const [message] = context;
		this.logger.error(message);
	}
}
