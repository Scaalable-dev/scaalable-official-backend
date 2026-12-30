/**
 * Shared SQL LIKE escaping and pagination metadata helpers reused across services.
 */

export const escapeLikePattern = (value) => value.replace(/[\\%_]/g, '\\$&');

export const parsePagination = ({ page = 1, limit = 10 } = {}) => {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 10));
  const offset = (safePage - 1) * safeLimit;
  return { page: safePage, limit: safeLimit, offset };
};

export const buildPaginationMeta = ({ page, limit, total }) => {
  const safeTotal = Number(total || 0);
  const totalPages = safeTotal === 0 ? 0 : Math.ceil(safeTotal / limit);

  return {
    page,
    limit,
    total: safeTotal,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
};
