import { fmt } from "@samva/markup/fmt";

// Formats money once for every channel in this directory. The email and the text message read the
// result as `view`. The compiler translates this function and never runs it.
export function prepare({ currency, items, total }) {
  return {
    items: items.map((item) => ({
      id: item.id,
      name: item.name,
      quantity: item.quantity,
      amount: fmt.money(item.price * item.quantity, currency),
    })),
    empty: items.length === 0,
    total: fmt.money(total, currency),
  };
}
