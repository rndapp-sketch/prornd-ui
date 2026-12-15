import { FRAPPE_BASE_URL } from "@/utils/frappeUrl";
import { parseFrappeError } from "@/utils/errorUtils";

const BASE = `${FRAPPE_BASE_URL}/api/method/rndopsapp.rndopsapp.kafka.data_api`;

export type KafkaDirection = "consumer" | "publish";

export interface KafkaListParams {
    direction: KafkaDirection;
    topic?: string;
    status?: string;
    project_number?: string;
    event_type?: string;
    reference_name?: string;
    search?: string;
    from_date?: string;
    to_date?: string;
    page?: number;
    page_size?: number;
    /** Adds the parsed JSON payload to every row; the server then caps page_size at 50 */
    include_payload?: 0 | 1;
}

export type KafkaRow = Record<string, any> & { name: string };

export interface KafkaList {
    rows: KafkaRow[];
    total: number;
    totalPages: number;
}

const call = async (method: string, params: Record<string, any>) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== "") query.set(k, String(v)); });
    const res = await fetch(`${BASE}.${method}?${query}`, { credentials: "include" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
        const parsed = json?._server_messages || json?.message ? parseFrappeError(json) : "";
        const exception = typeof json?.exception === "string" ? json.exception.replace(/^[\w.]+:\s*/, "") : "";
        throw new Error(parsed || exception || `Request failed (HTTP ${res.status} ${res.statusText})`);
    }
    return json?.message;
};

export const listKafkaMessages = async (params: KafkaListParams): Promise<KafkaList> => {
    const m = await call("list_kafka_messages", params);
    const rows: KafkaRow[] = Array.isArray(m) ? m : m?.data ?? m?.items ?? m?.messages ?? m?.rows ?? m?.records ?? [];
    const total = Number(m?.total ?? m?.total_count ?? rows.length) || 0;
    const size = Math.min(params.page_size || 25, params.include_payload ? 50 : 200);
    return { rows, total, totalPages: Number(m?.total_pages) || Math.max(1, Math.ceil(total / size)) };
};

export const getKafkaMessage = (direction: KafkaDirection, name: string): Promise<Record<string, any>> =>
    call("get_kafka_message", { direction, name });

export const getKafkaSummary = (from_date?: string): Promise<Record<string, any>> =>
    call("get_kafka_data_summary", { from_date });
