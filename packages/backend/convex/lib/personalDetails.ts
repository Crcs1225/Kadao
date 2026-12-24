import { ConvexError, v, type ObjectType } from "convex/values";

export const personalDetailsFields = {
  name: v.string(),
  phone: v.string(),
  birthday: v.union(v.string(), v.null()),
  address: v.union(v.object({ street: v.string(), city: v.string(), province: v.string() }), v.null()),
  emergencyContact: v.union(v.object({ name: v.string(), relationship: v.string(), phone: v.string() }), v.null()),
};

const PH_MOBILE = /^(\+639|09)\d{9}$/;
const cleanPhone = (s: string) => s.replace(/[\s()-]/g, "");

function ageOn(birthday: string, today: string) {
  const [by, bm, bd] = birthday.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = today.split("-").map(Number) as [number, number, number];
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

/** Kadao accounts are for adults (decided 2026-12-24; the store listing says 18 and over). */
const MIN_AGE = 18;

export function birthdayProblem(birthday: string, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday)) return "invalid_birthday";
  const date = new Date(birthday);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== birthday || birthday > today) {
    return "invalid_birthday";
  }
  const age = ageOn(birthday, today);
  if (age < MIN_AGE) return "underage";
  return age > 120 ? "invalid_birthday" : null;
}

const blankToNull = <T extends Record<string, string>>(o: T | null) => (o && Object.values(o).some((x) => x.trim()) ? o : null);

type PersonalDetails = ObjectType<typeof personalDetailsFields>;

export function validatePersonalDetails(args: Partial<PersonalDetails>, today: string) {
  const problems: string[] = [];
  const name = args.name?.replace(/[\p{Cc}\p{Cf}]/gu, " ").trim().replace(/\s+/g, " ");
  if (name !== undefined && (name.length < 2 || name.length > 80)) problems.push("name");
  const phone = args.phone === undefined ? undefined : cleanPhone(args.phone);
  if (phone && !PH_MOBILE.test(phone)) problems.push("phone");
  const birthday = args.birthday?.trim() || null;
  if (birthday && birthdayProblem(birthday, today)) problems.push("birthday");
  const address = blankToNull(args.address ?? null);
  if (address && (address.street.trim().length > 160 || address.city.trim().length < 2 || address.city.trim().length > 80 || address.province.trim().length < 2 || address.province.trim().length > 80)) problems.push("address");
  const contact = blankToNull(args.emergencyContact ?? null);
  const contactPhone = contact ? cleanPhone(contact.phone) : "";
  if (contact && (contact.name.trim().length < 2 || contact.name.trim().length > 80 || contact.relationship.trim().length > 40 || !PH_MOBILE.test(contactPhone))) problems.push("emergencyContact");
  if (problems.length) throw new ConvexError({ code: "invalid_details", fields: problems });
  return {
    ...(name !== undefined ? { name } : {}),
    ...(phone !== undefined ? { phone: phone || null } : {}),
    ...(args.birthday !== undefined ? { birthday: birthday ?? undefined } : {}),
    ...(args.address !== undefined ? { address: address ? { street: address.street.trim(), city: address.city.trim(), province: address.province.trim() } : undefined } : {}),
    ...(args.emergencyContact !== undefined ? { emergencyContact: contact ? { name: contact.name.trim(), relationship: contact.relationship.trim(), phone: contactPhone } : undefined } : {}),
  };
}
