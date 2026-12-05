import type { ExceptionFilter } from "@nestjs/common";
import { Catch, Logger } from "@nestjs/common";

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
	private readonly logger = new Logger(GlobalExceptionFilter.name);

	catch(exception: Error) {
		this.logger.error(
			`An unknown Error occurred ==> ${exception.name}\n`,
			exception.stack,
		);
	}
}
