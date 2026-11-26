export const generateOrderNumber = () => {
  const random = Math.random().toString(36).slice(2, 10).toUpperCase();

  return `ORD-${random}`;
};
