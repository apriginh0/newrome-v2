import { nanoid } from "nanoid";
import type { ChannelType, TemplateDispatchLog, WsEvent } from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";
import type { ClientService } from "./client-service.js";
import type { SettingsService } from "./settings-service.js";
import type { TemplateService } from "./template-service.js";

export type TemplateChannelSendResult = {
  status?: "sent" | "queued";
  queueItemId?: string | null;
} | void;

export type ChannelSenderMap = Partial<
  Record<
    ChannelType,
    (payload: {
      recipient: string;
      subject: string;
      body: string;
    }) => Promise<TemplateChannelSendResult>
  >
>;

interface DispatchRow {
  id: string;
  template_id: string;
  client_id: string | null;
  channel: ChannelType;
  recipient: string;
  subject: string;
  rendered_body: string;
  source: "ui" | "remote_email";
  status: "sent" | "failed" | "queued";
  error: string | null;
  queue_item_id: string | null;
  created_at: string;
}

function mapDispatch(row: DispatchRow): TemplateDispatchLog {
  return {
    id: row.id,
    templateId: row.template_id,
    clientId: row.client_id,
    channel: row.channel,
    recipient: row.recipient,
    subject: row.subject,
    renderedBody: row.rendered_body,
    source: row.source,
    status: row.status,
    error: row.error,
    queueItemId: row.queue_item_id ?? null,
    createdAt: row.created_at,
  };
}

export class TemplateDispatchService {
  private senders: ChannelSenderMap = {};

  constructor(
    private readonly db: DatabaseDriver,
    private readonly templateService: TemplateService,
    private readonly clientService: ClientService,
    private readonly settingsService: SettingsService,
    private readonly emitEvent: (event: WsEvent) => void,
  ) {}

  registerSender(
    channel: ChannelType,
    fn: (payload: {
      recipient: string;
      subject: string;
      body: string;
    }) => Promise<TemplateChannelSendResult>,
  ): void {
    this.senders[channel] = fn;
  }

  preview(templateId: string, clientId: string, variables?: Record<string, string>) {
    const template = this.templateService.getById(templateId);
    if (!template) throw new Error("Template not found");
    const client = this.clientService.getById(clientId);
    if (!client) throw new Error("Client not found");
    return this.templateService.render(template, client.name, variables);
  }

  async dispatch(input: {
    templateId: string;
    clientIds: string[];
    channels: ChannelType[];
    variables?: Record<string, string>;
    source: "ui" | "remote_email";
  }): Promise<TemplateDispatchLog[]> {
    if (this.settingsService.getSettings().operation.panicPaused) {
      throw new Error("Cannot dispatch templates while panic pause is active");
    }

    const template = this.templateService.getById(input.templateId);
    if (!template) throw new Error("Template not found");

    const logs: TemplateDispatchLog[] = [];
    for (const clientId of input.clientIds) {
      const client = this.clientService.getById(clientId);
      if (!client) {
        continue;
      }
      const rendered = this.templateService.render(template, client.name, input.variables);

      for (const channel of input.channels) {
        const recipient = channel === "email" ? client.email : client.whatsapp;
        if (!recipient) {
          logs.push(
            this.record({
              templateId: template.id,
              clientId: client.id,
              channel,
              recipient: "(missing)",
              subject: rendered.subject,
              renderedBody: rendered.body,
              source: input.source,
              status: "failed",
              error: `Client has no ${channel} configured`,
            }),
          );
          continue;
        }

        const sender = this.senders[channel];
        if (!sender) {
          logs.push(
            this.record({
              templateId: template.id,
              clientId: client.id,
              channel,
              recipient,
              subject: rendered.subject,
              renderedBody: rendered.body,
              source: input.source,
              status: "failed",
              error: `Channel "${channel}" is not connected`,
            }),
          );
          continue;
        }

        try {
          const result = await sender({
            recipient,
            subject: rendered.subject,
            body: rendered.body,
          });
          const status = result && result.status ? result.status : "sent";
          const queueItemId = result && result.queueItemId ? result.queueItemId : null;
          logs.push(
            this.record({
              templateId: template.id,
              clientId: client.id,
              channel,
              recipient,
              subject: rendered.subject,
              renderedBody: rendered.body,
              source: input.source,
              status,
              error: null,
              queueItemId,
            }),
          );
        } catch (error) {
          logs.push(
            this.record({
              templateId: template.id,
              clientId: client.id,
              channel,
              recipient,
              subject: rendered.subject,
              renderedBody: rendered.body,
              source: input.source,
              status: "failed",
              error: error instanceof Error ? error.message : String(error),
            }),
          );
        }
      }
    }

    return logs;
  }

  listLogs(limit = 100): TemplateDispatchLog[] {
    return this.db
      .all<DispatchRow>("SELECT * FROM template_dispatches ORDER BY created_at DESC LIMIT ?", limit)
      .map(mapDispatch);
  }

  updateStatusByQueueItemId(
    queueItemId: string,
    status: "sent" | "failed" | "queued",
    error?: string | null,
  ): TemplateDispatchLog | null {
    const updated = this.db.run(
      "UPDATE template_dispatches SET status = ?, error = ? WHERE queue_item_id = ?",
      status,
      error ?? null,
      queueItemId,
    );
    if (updated.changes === 0) return null;
    const row = this.db.get<DispatchRow>(
      "SELECT * FROM template_dispatches WHERE queue_item_id = ?",
      queueItemId,
    );
    if (!row) return null;
    const mapped = mapDispatch(row);
    this.emitEvent({
      type: "dispatch:completed",
      payload: mapped,
      timestamp: new Date().toISOString(),
    });
    return mapped;
  }

  private record(entry: Omit<TemplateDispatchLog, "id" | "createdAt">): TemplateDispatchLog {
    const id = nanoid();
    const createdAt = new Date().toISOString();
    this.db.run(
      `INSERT INTO template_dispatches
       (id, template_id, client_id, channel, recipient, subject, rendered_body, source, status, error, queue_item_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      entry.templateId,
      entry.clientId,
      entry.channel,
      entry.recipient,
      entry.subject,
      entry.renderedBody,
      entry.source,
      entry.status,
      entry.error,
      entry.queueItemId ?? null,
      createdAt,
    );
    const row = this.db.get<DispatchRow>("SELECT * FROM template_dispatches WHERE id = ?", id);
    if (!row) throw new Error("Failed to read dispatch log");
    const mapped = mapDispatch(row);
    this.emitEvent({
      type: "dispatch:completed",
      payload: mapped,
      timestamp: createdAt,
    });
    return mapped;
  }
}
