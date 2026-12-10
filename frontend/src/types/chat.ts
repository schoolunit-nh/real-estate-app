import type { UserSummary } from "./auth";
import type { PropertyTiny } from "./deal";

export interface InquiryThread {
  id: string;
  property_id: string;
  customer_id: string;
  agent_or_landlord_id: string;
  subject: string;
  updated_at: string;
  property?: PropertyTiny | null;
  customer?: UserSummary | null;
  partner?: UserSummary | null;
  last_message?: string | null;
  unread_count?: number;
}

export interface InquiryMessage {
  id: string;
  thread_id: string;
  sender_id: string;
  sender_name: string;
  sender_role: string;
  content: string;
  sent_at: string;
}
