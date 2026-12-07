import { useEffect, useState } from "react";
import { ProductCard, ProductCardSkeleton } from "../ProductCard";
import { SectionHeader } from "./Categories";
import { query, PRODUCT_CARD_COLUMNS } from "@/lib/turso";
import { Loader2 } from "lucide-react";

export function FeaturedProducts() {
  const [bestsellers, setBestsellers] = useState<any[]>([]);
  const [premiumPicks, setPremiumPicks] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function fetchProducts() {
      setIsLoading(true);
      try {
        // Query bestsellers and premium picks in parallel with strict safety
        const [bestData, premData] = await Promise.all([
          query(`SELECT ${PRODUCT_CARD_COLUMNS} FROM products WHERE is_active = 1 AND is_bestseller = 1 ORDER BY created_at DESC LIMIT 8`),
          query(`SELECT ${PRODUCT_CARD_COLUMNS} FROM products WHERE is_active = 1 AND is_premium = 1 ORDER BY created_at DESC LIMIT 8`)
        ]);

        setBestsellers(bestData || []);
        setPremiumPicks(premData || []);

      } catch (error) {
        console.error("Homepage Critical Fetch Error:", error);
        setBestsellers([]);
        setPremiumPicks([]);
      } finally {
        setIsLoading(false);
      }
    }
    
    fetchProducts();
  }, []);

  if (isLoading) {
    return (
      <section className="relative py-14 bg-gradient-to-b from-background to-secondary/30">
        <div className="mx-auto max-w-6xl px-4">
          <SectionHeader eyebrow="Must Have" title="Best Sellers" subtitle="Most popular devices this month" link="View All" to="/products" search={{ filter: "bestsellers" }} />
          <div className="mt-8 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <ProductCardSkeleton key={i} />
            ))}
          </div>
          <div className="mt-20">
            <SectionHeader eyebrow="Elite Selection" title="Premium Picks" subtitle="The highest quality accessories" link="View All" to="/products" search={{ filter: "premium" }} />
            <div className="mt-8 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <ProductCardSkeleton key={i} />
              ))}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="relative py-14 bg-gradient-to-b from-background to-secondary/30">
      <div className="mx-auto max-w-6xl px-4">
        {/* Best Sellers Section */}
        <SectionHeader eyebrow="Must Have" title="Best Sellers" subtitle="Most popular devices this month" link="View All" to="/products" search={{ filter: "bestsellers" }} />
        <div className="mt-8 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {bestsellers?.map((p: any, i: number) => (
            <ProductCard key={p?.id || i} p={p} index={i} />
          ))}
        </div>

        {/* Premium Picks Section */}
        <div className="mt-20">
          <SectionHeader eyebrow="Elite Selection" title="Premium Picks" subtitle="The highest quality accessories" link="View All" to="/products" search={{ filter: "premium" }} />
          <div className="mt-8 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {premiumPicks?.map((p: any, i: number) => (
              <ProductCard key={p?.id || i} p={p} index={i} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
