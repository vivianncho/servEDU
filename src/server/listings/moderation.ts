/** When true, new and edited listings skip the admin queue (handy for a pilot). */
export const autoApproveListings = () => process.env.LISTING_AUTO_APPROVE === "true";

/** Moderation state for a listing that was just created or edited. */
export const moderationAfterEdit = () => (autoApproveListings() ? "APPROVED" : "PENDING");
