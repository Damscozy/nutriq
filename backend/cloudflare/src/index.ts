import { DurableObject } from 'cloudflare:workers';

const PORT = 8080;
// Stops the API after 10 quiet minutes. Its jobs query the database every 15 seconds, so an API that never
// sleeps would also keep Neon awake and use up the free compute hours.
const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1000;
const DRAIN_MS = 5000;

type Env = { API: DurableObjectNamespace<ApiContainer>; FLOOD_LIMIT: RateLimit } & Record<string, unknown>;

function unavailable(): Response {
	return Response.json(
		{ error: { code: 'SERVICE_UNAVAILABLE', message: 'The service is restarting. Please try again shortly.' } },
		{ status: 503, headers: { 'Retry-After': '2', 'Cache-Control': 'no-store' } },
	);
}

// One IPv6 customer owns at least a /64, so the first four groups are one caller.
function callerKey(ip: string): string {
	if (!ip.includes(':')) return ip;
	const [head, tail] = ip.split('::');
	const groups = head ? head.split(':') : [];
	if (tail !== undefined) {
		const end = tail ? tail.split(':') : [];
		while (groups.length + end.length < 8) groups.push('0');
		groups.push(...end);
	}
	return groups.slice(0, 4).join(':');
}

async function flooding(env: Env, ip: string): Promise<boolean> {
	try {
		return !(await env.FLOOD_LIMIT.limit({ key: callerKey(ip) })).success;
	} catch (err) {
		console.error('flood limit unavailable', err); // the API's own limits still apply
		return false;
	}
}

export class ApiContainer extends DurableObject<Env> {
	private starting: Promise<void> | null = null;

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		if (ctx.container?.running) ctx.blockConcurrencyWhile(() => ctx.container!.setInactivityTimeout(INACTIVITY_TIMEOUT_MS));
	}

	private ensureStarted(): Promise<void> {
		this.starting ??= this.startOrReplace().finally(() => {
			this.starting = null;
		});
		return this.starting;
	}

	private async startOrReplace(): Promise<void> {
		const c = this.ctx.container!;
		// Every text variable and secret of this Worker becomes the API's environment (internal/config).
		const vars = Object.entries(this.env).filter((e): e is [string, string] => typeof e[1] === 'string');
		const env = { ...Object.fromEntries(vars), HTTP_ADDR: `:${PORT}` };
		// A running container keeps its image and environment, so a deploy or a changed secret has to replace it.
		const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([c.images.base, env])));
		const version = btoa(String.fromCharCode(...new Uint8Array(digest)));

		const replacing = c.running;
		if (c.running && (await this.ctx.storage.get('version')) !== version) {
			c.signal(15); // the Go server finishes open requests first
			for (const end = Date.now() + DRAIN_MS; c.running && Date.now() < end; ) await scheduler.wait(100);
			if (c.running) await c.destroy();
		}
		const starting = !c.running;
		const startedAt = Date.now();
		if (starting) {
			await this.ctx.storage.put('version', version);
			c.start({ image: c.images.base, instance: 'basic', enableInternet: true, env });
			c.monitor().catch((err) => console.error('api container exited', err));
			await c.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);
		}
		// start() returns before the server listens.
		for (let i = 0; i < 150; i++) {
			try {
				const res = await c.getTcpPort(PORT).fetch('http://api/health');
				await res.body?.cancel();
				if (res.ok) {
					if (starting) console.log(`api started in ${Date.now() - startedAt}ms`, { replacing, image: c.images.base, APP_ENV: this.env.APP_ENV, MAIL_DRIVER: this.env.MAIL_DRIVER });
					return;
				}
			} catch {
				/* not listening yet */
			}
			await scheduler.wait(200);
		}
		throw new Error('API container did not become healthy in 30s');
	}

	async fetch(request: Request): Promise<Response> {
		const url = new URL(request.url);
		url.protocol = 'http:'; // TLS ends at Cloudflare; the container speaks plain HTTP
		try {
			await this.ensureStarted();
			return await this.ctx.container!.getTcpPort(PORT).fetch(new Request(url, request));
		} catch (err) {
			console.error('api request failed', err);
			return unavailable();
		}
	}
}

const MAX_BODY_BYTES = 10 * 1024 * 1024;

export default {
	async fetch(request, env) {
		const contentLength = Number(request.headers.get('Content-Length') ?? '0');
		if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
			return Response.json(
				{ error: { code: 'VALIDATION_FAILED', message: 'Request body is too large.' } },
				{ status: 413, headers: { 'Cache-Control': 'no-store' } },
			);
		}
		// Overwrites whatever the caller sent: the API's rate limits trust this header (TRUST_PROXY_HEADERS).
		const headers = new Headers(request.headers);
		const ip = request.headers.get('CF-Connecting-IP') ?? '';
		headers.set('X-Forwarded-For', ip);
		if (request.url.startsWith('https://')) {
			headers.set('X-Forwarded-Proto', 'https');
		}
		// RevenueCat sends every customer's purchases from a few addresses, and the API limits and checks them itself.
		if (!new URL(request.url).pathname.startsWith('/api/v1/webhooks/') && (await flooding(env, ip))) {
			return Response.json(
				{ error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' } },
				{ status: 429, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' } },
			);
		}
		return env.API.getByName('main').fetch(new Request(request, { headers }));
	},
	async scheduled(_event, env) {
		const res = await env.API.getByName('main').fetch('https://api/health');
		if (!res.ok) throw new Error(`daily wake-up failed: ${res.status}`);
	},
} satisfies ExportedHandler<Env>;
