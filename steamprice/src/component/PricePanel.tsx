
import { useEffect, useState } from "react";
import { addToCart, getCart } from "../services/cartService";

import type {
  RegionalPricesResponse
} from "../types/steam";

interface Props {
  appId: string;
}

export default function PricePanel({ appId }: Props) {
  const [cartTotalUSD, setCartTotalUSD] = useState(0);
  const [cartTotalLoading, setCartTotalLoading] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const [addingToCart, setAddingToCart] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] =
    useState<RegionalPricesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  // const [cartTotalIDR, setCartTotalIDR] = useState(0);
  const [cartTotalIDRUSD, setCartTotalIDRUSD] = useState(0);

  async function loadCartSummary() {
    setCartTotalLoading(true);

    try {
      const cart = await getCart();

      setCartCount(cart.items.length);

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
        throw new Error("Extension runtime unavailable.");
      }

      const results = await Promise.all(
        cart.items.map(async (item) => {
          try {
            return await extensionApi.runtime!.sendMessage<RegionalPricesResponse>({
              type: "GET_REGIONAL_PRICES",
              appId: item.appId,
            });
          } catch {
            return null;
          }
        })
      );

      let usTotal = 0;
      let idrTotal = 0;
      let idrUsdTotal = 0;

      results.forEach((result) => {
        if (!result || result.error) return;

        // US total
        const usPrice = result.prices.find(
          (price) => price.region.countryCode === "us"
        );

        if (usPrice?.available && !usPrice.free && usPrice.price) {
          usTotal += usPrice.price.final / 100;
        }

        // Indonesia total and USD conversion
        const idrPrice = result.prices.find(
          (price) => price.region.countryCode === "id"
        );

        if (idrPrice?.available && !idrPrice.free && idrPrice.price) {
          idrTotal += idrPrice.price.final / 100;
          idrUsdTotal += idrPrice.usdEquivalent ?? 0;
        }
      });

      setCartTotalUSD(usTotal);
      // setCartTotalIDR(idrTotal);
      setCartTotalIDRUSD(idrUsdTotal);
    } catch (error) {
      console.error("Failed to load cart summary:", error);
    } finally {
      setCartTotalLoading(false);
    }
  }

  useEffect(() => {
    loadCartSummary();
  }, []);

  useEffect(() => {
    let cancelled = false;

    

    async function loadPrices() {
      setLoading(true);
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

        const result =
          await extensionApi.runtime.sendMessage<RegionalPricesResponse>({
            type: "GET_REGIONAL_PRICES",
            appId
          });

        if (cancelled) return;

        if (result.error) {
          setError(result.error);
        } else {
          setData(result);
        }
      } catch {
        if (!cancelled) {
          setError("Could not connect to SteamPrice.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadPrices();

    return () => {
      cancelled = true;
    };
  }, [appId]);

  async function handleAddToCart() {
  if (!data || addingToCart) return;

  setAddingToCart(true);

  try {
    const updatedCart = await addToCart(appId, data.gameName);

    // Refresh the cart count and total immediately.
    setCartCount(updatedCart.items.length);
    await loadCartSummary();

  } catch (error) {
    console.error("Failed to add game:", error);
  } finally {
    setAddingToCart(false);
  }
}

  return (
    <section className="sp-panel">
      <button
        className="sp-header"
        onClick={() => setExpanded(!expanded)}
      >
        <span className="sp-brand">
          <span className="sp-icon">S</span>
          SteamPrice
        </span>

        <span className="sp-toggle">
          {expanded ? "−" : "+"}
        </span>
      </button>

      {expanded && (
        <div className="sp-content">
          <div className="sp-subtitle">
            Regional price comparison
          </div>

          {loading && (
            <p className="sp-message">
              Loading regional prices...
            </p>
          )}

          {error && (
            <p className="sp-error">{error}</p>
          )}

          {!loading && data && (
            <>
              {data.prices.map((item) => (
                <div
                  className="sp-price-row"
                  key={item.region.countryCode}
                >
                  <div className="sp-region">
                    <span>{item.region.flag}</span>
                    <div>
                      <div className="sp-country">
                        {item.region.countryName}
                      </div>
                      <div className="sp-currency">
                        {item.region.currencyCode}
                      </div>
                    </div>
                  </div>

                  <div className="sp-price">
                    {item.free ? (
                          <span className="sp-free">Free</span>
                        ) : item.available && item.price ? (
                          <div className="sp-price-values">
                            <span className="sp-local-price">
                              {item.price.final_formatted}
                            </span>

                            {item.usdEquivalent !== null && (
                              <span className="sp-usd-price">
                                ≈ ${item.usdEquivalent.toFixed(2)} USD
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="sp-unavailable">Unavailable</span>
                        )}
                  </div>
                </div>
              ))}

              <div className="sp-footer">
                Prices retrieved from Steam storefronts
              </div>
            </>
          )}

          
          <div className="sp-cart-section">
            {/* Add to Cart button */}
            <button
              className="sp-cart-button"
              onClick={handleAddToCart}
              disabled={!data || addingToCart}
            >
              {addingToCart ? "Adding..." : "Add to Cart"}
            </button>

            {/* Cart count */}
            <span className="sp-cart-count">
              Cart: {cartCount} games
            </span>

            {/* Compact regional cart totals */}
            <div className="sp-cart-total">
              <div className="sp-cart-total-row">
                <span>🇺🇸 US</span>
                <strong>
                  {cartTotalLoading ? "..." : `$${cartTotalUSD.toFixed(2)} USD`}
                </strong>
              </div>

              <div className="sp-cart-total-row">
                <span>🇮🇩 ID equivalent</span>
                <strong>
                  {cartTotalLoading
                    ? "..."
                    : `≈ $${cartTotalIDRUSD.toFixed(2)} USD`}
                </strong>
              </div>
            </div>

            {/* View Cart button */}
            <button
              className="sp-view-cart-button"
              onClick={() => {
                const extensionApi = (
                  globalThis as typeof globalThis & {
                    chrome: {
                      runtime: {
                        sendMessage: (message: unknown) => Promise<unknown>;
                      };
                    };
                  }
                ).chrome;

                extensionApi.runtime.sendMessage({
                  type: "OPEN_CART",
                });
              }}
            >
              View Cart ({cartCount})
            </button>
          </div>

        </div>
      )}
    </section>
  );
}
