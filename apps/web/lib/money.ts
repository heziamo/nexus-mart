export function formatYuan(cents: number) {
  return `¥${(cents / 100).toFixed(2)}`;
}

export function statusLabel(status: string) {
  switch (status) {
    case "paid":
      return "已支付";
    case "pending":
      return "处理中";
    case "cancelled":
      return "已取消";
    default:
      return status;
  }
}
