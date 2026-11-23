
import { useEffect, useState } from "react";

import {
  getCart,
  removeFromCart,
  clearCart,
} from "../services/cartService";

import type { ShoppingCart, CartItem } from "../types/cart";
import type { RegionalPricesResponse } from "../types/steam";

type PriceMap = Record<string, RegionalPricesResponse>;

export default function CartPage() {
  const [cart, setCart] = useState<ShoppingCart>({
    items: [],
    updatedAt: Date.now(),
  });

  const [priceData, setPriceData] = useState<PriceMap>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch the latest prices for every game in the cart.
  async function refreshPrices(items: CartItem[]) {
    if (items.length === 0) {
      setPriceData({});
      return;
    }

    setRefreshing(true);
    setError(null);

    try {
      const extensionApi = (
        globalThis as typeof globalThis & {
          chrome?: {
            runtime?: {
              sendMessage: <T>(message: unknown) => Promise<T>;
            };
          };
        }
      ).chrome;

      if (!extensionApi?.runtime?.sendMessage) {
        throw new Error("Extension runtime is unavailable.");
      }

      const results = await Promise.all(
        items.map(async (item) => {
          try {
            const result =
              await extensionApi.runtime!.sendMessage<RegionalPricesResponse>({
                type: "GET_REGIONAL_PRICES",
                appId: item.appId,
              });

            return [item.appId, result] as const;
          } catch {
            return [
              item.appId,
              {
                appId: item.appId,
                gameName: item.name,
                prices: [],
                error: "Could not retrieve prices.",
              },
            ] as const;
          }
        })
      );

      setPriceData(Object.fromEntries(results));
    } catch (err) {
      console.error("Failed to refresh prices:", err);
      setError("Could not refresh cart prices.");
    } finally {
      setRefreshing(false);
    }
  }

  // Load saved cart when the page opens.
  useEffect(() => {
    async function loadCart() {
      try {
        const storedCart = await getCart();

        setCart(storedCart);

        await refreshPrices(storedCart.items);
      } catch (err) {
        console.error("Failed to load cart:", err);
        setError("Could not load your cart.");
      } finally {
        setLoading(false);
      }
    }

    loadCart();
  }, []);

  // Remove one game.
  async function handleRemove(appId: string) {
    try {
      const updatedCart = await removeFromCart(appId);

      setCart(updatedCart);

      setPriceData((previous) => {
        const updated = { ...previous };
        delete updated[appId];
        return updated;
      });
    } catch (err) {
      console.error("Failed to remove game:", err);
      setError("Could not remove this game.");
    }
  }

  // Clear the entire cart.
  async function handleClearCart() {
    const confirmed = window.confirm(
      "Are you sure you want to clear your cart?"
    );

    if (!confirmed) return;

    try {
      await clearCart();

      setCart({
        items: [],
        updatedAt: Date.now(),
      });

      setPriceData({});
    } catch (err) {
      console.error("Failed to clear cart:", err);
      setError("Could not clear your cart.");
    }
  }

  // Calculate the total in a particular region's native currency.
  function getRegionalTotal(countryCode: string) {
    return cart.items.reduce((total, item) => {
      const regionalPrice = priceData[item.appId]?.prices.find(
        (price) => price.region.countryCode === countryCode
      );

      if (!regionalPrice || !regionalPrice.available) return total;

      if (regionalPrice.free) return total;

      if (!regionalPrice.price) return total;

      return total + regionalPrice.price.final / 100;
    }, 0);
  }

  // Calculate the estimated USD equivalent for a region.
  function getRegionalUsdTotal(countryCode: string) {
    return cart.items.reduce((total, item) => {
      const regionalPrice = priceData[item.appId]?.prices.find(
        (price) => price.region.countryCode === countryCode
      );

      if (!regionalPrice?.available || regionalPrice.free) {
        return total;
      }

      return total + (regionalPrice.usdEquivalent ?? 0);
    }, 0);
  }

  // Calculate an approximate effective exchange rate for the cart.
  function getExchangeRate(countryCode: string) {
    const localTotal = getRegionalTotal(countryCode);
    const usdTotal = getRegionalUsdTotal(countryCode);

    if (usdTotal === 0) return null;

    return localTotal / usdTotal;
  }

  // Format prices using the correct currency.
  function formatCurrency(amount: number, currency: string) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "IDR" ? 0 : 2,
    }).format(amount);
  }

  if (loading) {
    return <main className="cart-page">Loading cart...</main>;
  }

  return (
    <main className="cart-page">
      <header className="cart-header">
        <div>
          <h1>SteamPrice</h1>
          <p>Your game shopping list</p>
        </div>

        <span>{cart.items.length} games</span>
      </header>

      <section className="cart-content">
        <div className="cart-title">
          <h2>Your Cart</h2>

          <div>
            <button
              onClick={() => refreshPrices(cart.items)}
              disabled={refreshing || cart.items.length === 0}
            >
              {refreshing ? "Refreshing..." : "Refresh Prices"}
            </button>

            {cart.items.length > 0 && (
              <button onClick={handleClearCart}>
                Clear Cart
              </button>
            )}
          </div>
        </div>

        {error && <p className="cart-error">{error}</p>}

        {cart.items.length === 0 ? (
          <p>Your cart is empty. Add some games from Steam!</p>
        ) : (
          cart.items.map((item) => {
            const result = priceData[item.appId];

            return (
              <article className="cart-item" key={item.appId}>
                <div>
                  <h3>{item.name}</h3>

                  <p>Steam App ID: {item.appId}</p>

                  {!result && (
                    <p>
                      {refreshing
                        ? "Loading prices..."
                        : "Prices unavailable"}
                    </p>
                  )}

                  {result?.error && (
                    <p className="cart-error">{result.error}</p>
                  )}

                  {result && (
                    <div className="cart-regional-prices">
                      {result.prices.map((price) => (
                        <p key={price.region.countryCode}>
                          {price.region.flag} {price.region.countryName}:{" "}
                          {price.free
                            ? "Free"
                            : price.available && price.price
                              ? price.price.final_formatted
                              : "Unavailable"}
                        </p>
                      ))}
                    </div>
                  )}
                </div>

                <button onClick={() => handleRemove(item.appId)}>
                  Remove
                </button>
              </article>
            );
          })
        )}

        {cart.items.length > 0 && (
          <section className="cart-totals">
            <h2>Regional Totals</h2>

            {/* United States */}
            <div>
              <span>🇺🇸 United States</span>
              <strong>
                {formatCurrency(getRegionalTotal("us"), "USD")}
              </strong>
            </div>

            {/* Indonesia */}
            <div>
              <span>🇮🇩 Indonesia</span>
              <strong>
                {formatCurrency(getRegionalTotal("id"), "IDR")}
              </strong>
            </div>

            <p className="cart-usd-equivalent">
              ≈ {formatCurrency(getRegionalUsdTotal("id"), "USD")}
            </p>

            {getExchangeRate("id") !== null && (
              <p className="cart-exchange-rate">
                Approx. rate: 1 USD ≈{" "}
                {formatCurrency(getExchangeRate("id")!, "IDR")}
              </p>
            )}

            {/* Germany */}
            <div>
              <span>🇩🇪 Germany</span>
              <strong>
                {formatCurrency(getRegionalTotal("de"), "EUR")}
              </strong>
            </div>

            <p className="cart-usd-equivalent">
              ≈ {formatCurrency(getRegionalUsdTotal("de"), "USD")}
            </p>

            {getExchangeRate("de") !== null && (
              <p className="cart-exchange-rate">
                Approx. rate: 1 USD ≈{" "}
                {formatCurrency(getExchangeRate("de")!, "EUR")}
              </p>
            )}

            <p>
              USD equivalents are estimates based on exchange rates.
              Unavailable games are excluded from totals.
            </p>
          </section>
        )}
      </section>
    </main>
  );
}
