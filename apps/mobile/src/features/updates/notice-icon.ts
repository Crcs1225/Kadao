import type { NoticeTopic } from '@kadao/core';
import { BedDouble, Bell, CalendarCheck, Car, Compass, FileCheck, MessageCircle, ShieldCheck, TicketPercent, UtensilsCrossed, Wallet, type LucideIcon } from 'lucide-react-native';

/** Icon for what a notice is about. */
export const NOTICE_ICON: Record<NoticeTopic, LucideIcon> = {
  promotion: TicketPercent, chat: MessageCircle, safety: ShieldCheck, money: Wallet, papers: FileCheck, food: UtensilsCrossed,
  ride: Car, tour: Compass, stay: BedDouble, booking: CalendarCheck, other: Bell,
};
