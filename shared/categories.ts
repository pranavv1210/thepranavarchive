export interface Category {
  slug: string;
  name: string;
  subcategories: string[];
}

export const categories: Category[] = [
  {
    slug: "tops",
    name: "Tops",
    subcategories: [
      "Formal Shirts", "Casual Shirts", "Polo Shirts", "T-Shirts", "Oversized T-Shirts",
      "Hoodies", "Sweatshirts",
    ],
  },
  {
    slug: "bottoms",
    name: "Bottoms",
    subcategories: [
      "Jeans", "Chinos", "Formal Trousers", "Casual Trousers", "Cargo Pants", "Track Pants",
      "Joggers", "Shorts", "Night Pants",
    ],
  },
  {
    slug: "outerwear",
    name: "Outerwear",
    subcategories: ["Jackets", "Blazers", "Winter Wear", "Coats"],
  },
  {
    slug: "footwear",
    name: "Footwear",
    subcategories: [
      "Sneakers", "Running Shoes", "Formal Shoes", "Loafers", "Boots", "Sandals", "Slippers",
    ],
  },
  {
    slug: "accessories",
    name: "Accessories",
    subcategories: [
      "Watches", "Sunglasses", "Belts", "Wallets", "Caps", "Bags", "Other Accessories",
    ],
  },
  {
    slug: "other-clothing",
    name: "Other Clothing",
    subcategories: ["Gym Wear", "Innerwear", "Ethnic Wear", "Sleepwear", "Swimwear"],
  },
];
