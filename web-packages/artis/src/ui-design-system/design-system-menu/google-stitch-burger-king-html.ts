export const GOOGLE_STITCH_BURGER_KING_HTML = String.raw`<!DOCTYPE html><html class="light" lang="en" style=""><head>
<meta charset="utf-8">
<meta content="width=device-width, initial-scale=1.0" name="viewport">
<title>BURGER KING | Flame-Grilled Since 1954</title>
<script src="https://cdn.tailwindcss.com?plugins=forms,container-queries"></script>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@700;800&amp;family=Be+Vietnam+Pro:wght@400;700&amp;family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&amp;display=swap" rel="stylesheet">
<link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&amp;display=swap" rel="stylesheet">
<link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@100..900&amp;family=Plus+Jakarta+Sans:wght@100..900&amp;display=swap" rel="stylesheet">
<style>
        .material-symbols-outlined {
            font-variation-settings: 'FILL' 0, 'wght' 400, 'GRAD' 0, 'opsz' 24;
        }
        .toasted-shadow {
            box-shadow: 0 10px 30px -5px rgba(80, 35, 20, 0.15);
        }
        .whopper-float {
            animation: float 6s ease-in-out infinite;
        }
        @keyframes float {
            0%, 100% { transform: translateY(0) rotate(0deg); }
            50% { transform: translateY(-20px) rotate(2deg); }
        }
        .text-shadow-bbq {
            text-shadow: 2px 2px 0px rgba(80, 35, 20, 0.1);
        }
        .bg-flame-gradient {
            background: linear-gradient(135deg, #a91a00 0%, #d62300 100%);
        }
    </style>
<script id="tailwind-config">
        tailwind.config = {
            darkMode: "class",
            theme: {
                extend: {
                    "colors": {
                        "surface-tint": "#b91d00",
                        "on-surface": "#1f1b0f",
                        "secondary": "#994700",
                        "on-surface-variant": "#5d403a",
                        "background": "#fff8f0",
                        "on-tertiary-container": "#ffeeea",
                        "surface-container-low": "#fdf3de",
                        "inverse-on-surface": "#faf0dc",
                        "on-primary-fixed": "#3e0400",
                        "tertiary-fixed-dim": "#feb59e",
                        "surface": "#fff8f0",
                        "on-background": "#1f1b0f",
                        "outline-variant": "#e7bdb5",
                        "primary-container": "#d62300",
                        "on-secondary": "#ffffff",
                        "on-primary-fixed-variant": "#8e1400",
                        "on-primary": "#ffffff",
                        "surface-variant": "#ebe2ce",
                        "primary": "#a91a00",
                        "inverse-primary": "#ffb4a5",
                        "surface-bright": "#fff8f0",
                        "on-secondary-container": "#632b00",
                        "error": "#ba1a1a",
                        "secondary-container": "#fd8530",
                        "tertiary-container": "#9a5f4c",
                        "surface-container-lowest": "#ffffff",
                        "tertiary-fixed": "#ffdbd0",
                        "on-tertiary": "#ffffff",
                        "secondary-fixed-dim": "#ffb68b",
                        "primary-fixed-dim": "#ffb4a5",
                        "on-tertiary-fixed": "#360f03",
                        "on-tertiary-fixed-variant": "#6c3928",
                        "inverse-surface": "#353023",
                        "outline": "#926f68",
                        "surface-container-high": "#f1e7d3",
                        "on-secondary-fixed": "#321200",
                        "on-primary-container": "#ffeeea",
                        "on-error": "#ffffff",
                        "on-secondary-fixed-variant": "#753400",
                        "surface-dim": "#e3d9c6",
                        "tertiary": "#7e4736",
                        "error-container": "#ffdad6",
                        "primary-fixed": "#ffdad3",
                        "secondary-fixed": "#ffdbc8",
                        "on-error-container": "#93000a",
                        "surface-container-highest": "#ebe2ce",
                        "surface-container": "#f7edd9"
                    },
                    "borderRadius": {
                        "DEFAULT": "0.25rem",
                        "lg": "0.5rem",
                        "xl": "0.75rem",
                        "full": "9999px"
                    },
                    "spacing": {
                        "xs": "4px",
                        "lg": "48px",
                        "base": "8px",
                        "md": "24px",
                        "sm": "12px",
                        "xl": "80px",
                        "gutter": "24px",
                        "margin-desktop": "64px",
                        "margin-mobile": "16px"
                    },
                    "fontFamily": {
                        "headline-lg": ["Plus Jakarta Sans"],
                        "body-md": ["Be Vietnam Pro"],
                        "display-lg-mobile": ["Plus Jakarta Sans"],
                        "body-lg": ["Be Vietnam Pro"],
                        "button": ["Plus Jakarta Sans"],
                        "display-lg": ["Plus Jakarta Sans"],
                        "label-lg": ["Be Vietnam Pro"],
                        "headline-md": ["Plus Jakarta Sans"]
                    },
                    "fontSize": {
                        "headline-lg": ["32px", {"lineHeight": "1.2", "fontWeight": "800"}],
                        "body-md": ["16px", {"lineHeight": "1.5", "fontWeight": "400"}],
                        "display-lg-mobile": ["40px", {"lineHeight": "1.1", "letterSpacing": "-0.01em", "fontWeight": "800"}],
                        "body-lg": ["18px", {"lineHeight": "1.6", "fontWeight": "400"}],
                        "button": ["16px", {"lineHeight": "1", "letterSpacing": "0.02em", "fontWeight": "700"}],
                        "display-lg": ["64px", {"lineHeight": "1.1", "letterSpacing": "-0.02em", "fontWeight": "800"}],
                        "label-lg": ["14px", {"lineHeight": "1.2", "fontWeight": "700"}],
                        "headline-md": ["24px", {"lineHeight": "1.2", "fontWeight": "700"}]
                    }
                },
            },
        }
    </script>
</head>
<body class="bg-background text-on-surface font-body-md selection:bg-secondary-container selection:text-on-secondary-container">
<!-- Top Navigation Bar -->
<nav class="sticky top-0 w-full z-50 shadow-md bg-surface flex justify-between items-center px-margin-desktop py-base max-w-[1280px] mx-auto">
<div class="flex items-center gap-md">
<span class="font-headline-md text-headline-md font-extrabold text-primary">BURGER KING</span>
<div class="hidden md:flex gap-base">
<a class="font-button text-button uppercase text-primary font-bold border-b-2 border-primary px-sm py-xs transition-transform duration-200 hover:scale-105" href="#">Menu</a>
<a class="font-button text-button uppercase text-on-surface px-sm py-xs hover:text-primary transition-transform duration-200 hover:scale-105" href="#">Offers</a>
<a class="font-button text-button uppercase text-on-surface px-sm py-xs hover:text-primary transition-transform duration-200 hover:scale-105" href="#">Locations</a>
<a class="font-button text-button uppercase text-on-surface px-sm py-xs hover:text-primary transition-transform duration-200 hover:scale-105" href="#">Delivery3333<br><br></a>
</div>
</div>
<div class="flex items-center gap-sm">
<button class="bg-primary text-on-primary font-button text-button uppercase px-md py-sm rounded-full transition-all duration-150 active:scale-95 hover:scale-105 shadow-md">Order Now</button>
<button class="md:hidden text-on-surface p-base">
<span class="material-symbols-outlined">menu</span>
</button>
</div>
</nav>
<main class="overflow-x-hidden">
<!-- Hero Section -->
<section class="relative min-h-[85vh] flex items-center bg-surface-container-low overflow-hidden">
<div class="absolute inset-0 opacity-10">
<div class="w-full h-full bg-[radial-gradient(#a91a00_1px,transparent_1px)] [background-size:24px_24px]"></div>
</div>
<div class="container mx-auto px-margin-desktop grid grid-cols-1 lg:grid-cols-2 gap-xl items-center relative z-10">
<div class="flex flex-col gap-md text-center lg:text-left">
<div class="inline-flex items-center gap-xs bg-secondary-container text-on-secondary-container px-sm py-xs rounded-full w-fit mx-auto lg:mx-0">
<span class="material-symbols-outlined text-[18px]" style="font-variation-settings: 'FILL' 1;">local_fire_department</span>
<span class="font-label-lg text-label-lg uppercase tracking-wider">The Real Deal</span>
</div>
<img src="https://lh3.googleusercontent.com/aida-public/AB6AXuCzSBZVJ8nXUo3REQQUPZd_4PtcmutHFuGTt0kmcVO-0fOzeTjz5kFXFttj_tWGaacLL7Sv89kMEAWD94b3Yj-iWg52QNyWrcPXbeiIfd896r1-8djYqWLZj8EhNgHkOjYd4CWNQ27t1XYPh0Jng95Scdvqd5y2YoKbqe-Z88nScTS5GKxPS18SGStMra08dU043BI2qylg1gLMRoAfPpDzZsqwOS5xgbn_3O8q4dHO7pHpqkwL29ngRObnSStW52SsA3lRK84Esaw" alt="FLAME-GRILLED SINCE 1954" class="w-full h-auto max-w-full">
<p class="font-body-lg text-body-lg text-on-surface-variant max-w-xl">
                        Accept no substitutes. Every Whopper is grilled over real fire to lock in that messy, authentic, juice-dripping goodness you've loved for 70 years.
                    </p>
<div class="flex flex-wrap gap-md justify-center lg:justify-start pt-base">
<button class="bg-primary text-on-primary font-button text-button uppercase px-xl py-md rounded-full shadow-lg hover:scale-105 transition-transform">Get a Whopper</button>
<button class="bg-transparent border-2 border-primary text-primary font-button text-button uppercase px-xl py-md rounded-full hover:bg-primary/5 transition-colors">View Menu</button>
</div>
</div>
<div class="relative whopper-float">
<div class="absolute -inset-4 bg-flame-gradient rounded-full blur-[100px] opacity-20"></div>
<img alt="The Ultimate Whopper" class="relative z-10 w-full h-auto drop-shadow-2xl scale-110" data-alt="A macro, high-resolution close-up of a messy, authentic Burger King Whopper burger. The focus is on a thick, flame-grilled beef patty with visible grill marks, topped with melting layers of golden yellow American cheese cascading down the sides. Fresh, vibrant red tomato slices, crisp green lettuce, and white onions are visible under a toasted sesame seed bun. The overall aesthetic is warm, appetizing, and tactile, featuring a rich palette of deep browns, fire reds, and warm cream tones with soft, diffused studio lighting." src="https://lh3.googleusercontent.com/aida-public/AB6AXuClYd6Yk_PXtH70x-0dRjRGSMz39FCcDbYj2Ei7EeE8i_HhGaXlz2gfshw8Op3wCt7ETVzNaK9OOr68IkWiSWXqmX4ujEgtfDB7mlyA0U8UpnE_oniULi6UD2Zg9CZEm4B3yWeBfuIF-suatAkMS5FV-41MpvAxWgD4A0XJxTi8XKWICKSpdYZEZrubQWBW3mm3O66AJY3K-mu6wUrwU0Zf1mtO_bG3aKEwdlV8JvxRUEBxJ3nhBXNICHkYTE0IdmMt7fk9PNE9VNs">
</div>
</div>
</section>
<!-- Promotional Banner: $5 Your Way Meal -->
<section class="bg-secondary-container py-md">
<div class="max-w-[1280px] mx-auto px-margin-desktop flex flex-col md:flex-row justify-between items-center gap-md">
<div class="flex items-center gap-md">
<div class="bg-primary text-on-primary rounded-full w-16 h-16 flex items-center justify-center font-display-lg text-[32px] font-extrabold shadow-md">$5</div>
<div>
<h3 class="font-headline-md text-headline-md text-on-secondary-container uppercase">The $5 Your Way Meal</h3>
<p class="font-body-md text-on-secondary-container/80">Choose your burger, nuggets, fries, and a drink.</p>
</div>
</div>
<button class="bg-on-secondary-container text-secondary-container font-button text-button uppercase px-lg py-sm rounded-full hover:scale-105 transition-transform shadow-md">Claim Offer</button>
</div>
</section>
<!-- Trending Now (Fiery Menu) -->
<section class="py-xl bg-surface">
<div class="max-w-[1280px] mx-auto px-margin-desktop">
<div class="flex justify-between items-end mb-xl">
<div>
<h2 class="font-headline-lg text-headline-lg text-primary uppercase mb-xs">Trending Now</h2>
<p class="text-on-surface-variant font-body-lg">The hottest picks from our Fiery Menu.</p>
</div>
<a class="text-primary font-button uppercase border-b-2 border-primary/20 hover:border-primary transition-colors pb-1" href="#">See All Hot Picks</a>
</div>
<div class="grid grid-cols-1 md:grid-cols-3 gap-gutter">
<!-- Bento Card 1: Main Feature -->
<div class="md:col-span-2 group relative overflow-hidden rounded-xl toasted-shadow bg-surface-container h-[400px]">
<img alt="Fiery King" class="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-110" data-alt="A professional food photography shot of a spicy gourmet burger with jalapeños and spicy red sauce dripping from the sides. The burger is placed on a rustic wooden surface with small glowing embers in the background to suggest flame-grilling. The lighting is moody and dramatic, emphasizing the texture of the spicy glaze and the crispiness of the bacon. The color palette is dominated by intense fire reds, deep browns, and warm golden hues, creating a sense of heat and flavor." src="https://lh3.googleusercontent.com/aida-public/AB6AXuDYwxjN7UhuCG_9SPfeKQ5RMalys4OkBGILS21-47MCzxmA7Kr_CFeXEvLZEINfZ0k-ckBbR8we5wyG2YpzVD7YPOzCoOfyogtefkvSm7D5bY1ZBjN5JR5K1vflyTo1JD0hahBmAnJbOfX3j6S5Ms8KGOfLsl3WDIMY5JAea7fit8LZbhJJTIABw6y5PRSKnnWZejCDyh_1ks0u0yHQ92DIjUFAYiwbJFLUfxagsUCzHandc5ce9Y4A5qQE8CITMSR_OcNm2cJNk1E">
<div class="absolute inset-0 bg-gradient-to-t from-on-surface via-transparent to-transparent opacity-80"></div>
<div class="absolute bottom-0 left-0 p-lg flex flex-col gap-sm">
<span class="bg-primary text-on-primary font-label-lg px-sm py-xs rounded w-fit">NEW &amp; FIERY</span>
<h3 class="font-display-lg-mobile text-display-lg-mobile text-white uppercase">The Ghost Pepper King</h3>
<button class="bg-white text-primary font-button uppercase px-lg py-sm rounded-full w-fit hover:bg-primary hover:text-white transition-all">Order For $8.49</button>
</div>
</div>
<!-- Bento Card 2 -->
<div class="group relative overflow-hidden rounded-xl toasted-shadow bg-surface-container h-[400px]">
<img alt="Spicy Nuggets" class="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-110" data-alt="A close-up shot of crispy, golden-brown chicken nuggets coated in a vibrant red spicy seasoning. One nugget is partially broken to show the juicy white meat inside. The nuggets are piled in a signature Burger King container on a warm cream-colored background. The lighting is bright and cheerful, emphasizing the crunchy texture of the breading. The color scheme focuses on flame orange, bright red, and warm white, matching a modern fast-food aesthetic." src="https://lh3.googleusercontent.com/aida-public/AB6AXuAlZf2wRVNPmczIXalGjllc1yCSQ8eUknN8ANV1ZzXnmrbs0TK6sRyz2WrXyZ4pk31198wd7yPb22OMmQFTDKtRuH34bYUBoO7J00OBaK_Ylb-_DULANALveGHJVVMrw5opYhAfvNbUGg-lmaRaI9GM3ekplKc9jf9Zobaw_-w3kn7GoZu-UXFK3HQEA5WDXIXrIgF-QWNBlb29ZyQDvAaKi2TmvnEFtf5lo-taFVhP4GN-tFz4AKv9y_uXnIUsZbh8SklQghNFor8">
<div class="absolute inset-0 bg-gradient-to-t from-on-surface/60 to-transparent"></div>
<div class="absolute bottom-0 left-0 p-md flex flex-col gap-xs">
<h3 class="font-headline-md text-white uppercase">8pc Fiery Nuggets</h3>
<p class="text-white/80 font-body-md mb-sm">Crispy heat in every bite.</p>
<button class="bg-primary text-on-primary font-button uppercase px-md py-sm rounded-full w-fit text-sm">Add to Bag</button>
</div>
</div>
</div>
</div>
</section>
<!-- Local Favorites Section -->
<section class="py-xl bg-surface-container-low">
<div class="max-w-[1280px] mx-auto px-margin-desktop">
<div class="text-center mb-xl">
<h2 class="font-headline-lg text-headline-lg text-primary uppercase">Local Favorites</h2>
<p class="text-on-surface-variant font-body-lg">What your neighbors are eating right now.</p>
</div>
<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-md">
<!-- Item 1 -->
<div class="bg-surface rounded-xl overflow-hidden toasted-shadow hover:-translate-y-2 transition-transform duration-300">
<div class="h-48 overflow-hidden">
<img alt="Bacon King" class="w-full h-full object-cover" data-alt="A decadent bacon cheeseburger with multiple patties and thick-cut crispy bacon slices overflowing from the sides. The cheese is melted and glossy, creating a rich texture. The image is shot from a low angle to make the burger look monumental. The lighting is warm and highlights the moisture on the beef patties and the glisten of the bacon fat. The background is a soft-focus warm kitchen setting, reinforcing the authentic, flame-grilled theme." src="https://lh3.googleusercontent.com/aida-public/AB6AXuC5csVqL1msa1Wx0P7KjKFC1M2RfqljRYPcc_z29KmwgJTcv6r27HpoY7ccQu-F-7yOVae1vf86wjJQ8knMh8h6F67cdU83cDhdW742W9f3RI_z0SCO8KPnog42Y-A6-V0sxVGO7YmSEe2QaOhCDetsNFk0cAa4CLD6R-F8JPWEh3LjaSY3-zZZ1eXrcCvsultX45uuZR7kUM7S0zo6SUCi90TgkSlAX0uCwWjrVDiDHevyAJg7B7GJZaZ32bsDqbCangwf7mRzH14">
</div>
<div class="p-md flex flex-col gap-sm">
<div class="flex justify-between items-start">
<h4 class="font-headline-md text-on-surface uppercase text-lg">Bacon King</h4>
<span class="text-primary font-bold">$7.99</span>
</div>
<p class="text-on-surface-variant text-sm line-clamp-2">Two ¼ lb* flame-grilled beef patties, topped with a hearty portion of thick-cut smoked bacon.</p>
<button class="mt-sm bg-surface-container-highest text-on-surface font-button text-sm uppercase py-sm rounded-full hover:bg-primary hover:text-on-primary transition-colors">Add</button>
</div>
</div>
<!-- Item 2 -->
<div class="bg-surface rounded-xl overflow-hidden toasted-shadow hover:-translate-y-2 transition-transform duration-300">
<div class="h-48 overflow-hidden">
<img alt="Impossible Whopper" class="w-full h-full object-cover" data-alt="A plant-based Impossible Whopper presented elegantly with fresh green lettuce, crisp onions, and juicy tomatoes. The patty has visible flame-grilled marks, indistinguishable from real beef. The lighting is clean and natural, emphasizing the freshness of the vegetables. The surrounding atmosphere is bright and airy, using a light mode aesthetic with warm cream and soft orange accents to convey a modern, conscious eating choice." src="https://lh3.googleusercontent.com/aida-public/AB6AXuAyUV2S6Yz1mtZl9JFpi-S20byWgMefzKIFLurXALqfr3pvVgaY8GzSiFfxDet6inSiNFLW_Q9uDzI7nLSPdUo37W3vwK2VqTnivCiSC6aCUvGlLc-3VCjjeI1aLvO4fDnu9zmlJuf_Ukvmos9eqNcWUO99m_zQLNx0gMyGZpgM2wBZ9b2X1Mg7ogoZABLn7WRdI205ndgjtd3tpo23HB0Km6Ba65ZrOe5cWELPTh7QNvKbqkhHq5SLuFikGEnfH-ZSyDXbOHXVo_I">
</div>
<div class="p-md flex flex-col gap-sm">
<div class="flex justify-between items-start">
<h4 class="font-headline-md text-on-surface uppercase text-lg">Impossible™ Whopper</h4>
<span class="text-primary font-bold">$6.99</span>
</div>
<p class="text-on-surface-variant text-sm line-clamp-2">100% Whopper, 0% Beef. Flame-grilled plant-based patty topped with fresh produce.</p>
<button class="mt-sm bg-surface-container-highest text-on-surface font-button text-sm uppercase py-sm rounded-full hover:bg-primary hover:text-on-primary transition-colors">Add</button>
</div>
</div>
<!-- Item 3 -->
<div class="bg-surface rounded-xl overflow-hidden toasted-shadow hover:-translate-y-2 transition-transform duration-300">
<div class="h-48 overflow-hidden">
<img alt="Chicken Fries" class="w-full h-full object-cover" data-alt="A stack of signature long and thin chicken fries with a perfectly crispy, seasoned golden batter. A side of creamy dipping sauce is partially visible. The lighting is sharp and detailed, showing the fine seasoning particles on the fries. The background is a minimalist warm white, making the vibrant orange and brown tones of the chicken fries pop. The composition is dynamic and fun, perfect for a trending fast-food snack item." src="https://lh3.googleusercontent.com/aida-public/AB6AXuA4MNJ0duHGN8mCzu3tjigucdaIkq7EOfLwVdI_jRWm-dKYPUjbtrLsUCqf237Ymc8eu79idJwNQlipHHRI4Bm7yHsRarnFeZyqRAHa5fNE9_dUZw0U26BodwmwKqSJaRlBhS6F5PnCr9aQvyO_2OLz-3sJmwvUCzP2lzyfPePadl3HJSnJ4R7sXzvIgt1ub6RZ1-752sXxsUe8K20Ha52wbhYAcDme_HXbrWY1pmXZeM-dpyEg14mZycxzmaFV8KmWVGdthFplxTU">
</div>
<div class="p-md flex flex-col gap-sm">
<div class="flex justify-between items-start">
<h4 class="font-headline-md text-on-surface uppercase text-lg">Chicken Fries</h4>
<span class="text-primary font-bold">$4.29</span>
</div>
<p class="text-on-surface-variant text-sm line-clamp-2">Crispy, breaded white meat chicken shaped like fries for ultimate dipping.</p>
<button class="mt-sm bg-surface-container-highest text-on-surface font-button text-sm uppercase py-sm rounded-full hover:bg-primary hover:text-on-primary transition-colors">Add</button>
</div>
</div>
<!-- Item 4 -->
<div class="bg-surface rounded-xl overflow-hidden toasted-shadow hover:-translate-y-2 transition-transform duration-300">
<div class="h-48 overflow-hidden">
<img alt="Hershey Pie" class="w-full h-full object-cover" data-alt="A slice of Hershey's Chocolate Crème Pie with a dark chocolate crust, creamy chocolate filling, and whipped topping with chocolate chips. The image is a close-up that highlights the creamy, fluffy texture of the filling and the crunch of the chips. The lighting is soft and decadent, emphasizing the dessert's indulgence. The overall aesthetic is rich and satisfying, dominated by chocolate browns and creamy whites." src="https://lh3.googleusercontent.com/aida-public/AB6AXuDNLHAxTCEoMD_QdY80lcZ9vu0Xo0prKvcl-aPVBI_JPvBq5L-rByKTULsC39Rm_K21gFNAmJtl7RdK8f1c2UCFi5xW9d7tG5f5ddWcRlVIT-fwwirkq0D5K8_01nqTU-l-WW82w-VdClQHGGixmIQYGdW-nmLIFb9e9blm35kYWGente8p4_nA5hsIvkgIzAgHeyOMJI0doioGRDsZtfA2iq7a7K5BJoKmtQXQ3VbSrRRRIqcHRSl1_-DUeXeenCAUk1VyD-yexQE">
</div>
<div class="p-md flex flex-col gap-sm">
<div class="flex justify-between items-start">
<h4 class="font-headline-md text-on-surface uppercase text-lg">Hershey's Pie</h4>
<span class="text-primary font-bold">$2.49</span>
</div>
<p class="text-on-surface-variant text-sm line-clamp-2">Crunchy chocolate crust and chocolate crème filling, topped with real HERSHEY’S® chips.</p>
<button class="mt-sm bg-surface-container-highest text-on-surface font-button text-sm uppercase py-sm rounded-full hover:bg-primary hover:text-on-primary transition-colors">Add</button>
</div>
</div>
</div>
</div>
</section>
<!-- Royal Perks CTA -->
<section class="py-xl overflow-hidden">
<div class="max-w-[1280px] mx-auto px-margin-desktop">
<div class="bg-on-surface rounded-3xl p-xl flex flex-col lg:flex-row items-center gap-xl relative overflow-hidden">
<div class="absolute top-0 right-0 w-64 h-64 bg-primary/20 rounded-full -mr-32 -mt-32 blur-3xl"></div>
<div class="absolute bottom-0 left-0 w-48 h-48 bg-secondary/20 rounded-full -ml-24 -mb-24 blur-3xl"></div>
<div class="relative z-10 flex-1 text-center lg:text-left">
<h2 class="font-display-lg-mobile text-display-lg-mobile text-surface uppercase mb-md">Join the Royal Perks</h2>
<p class="text-surface-variant text-body-lg mb-xl max-w-lg mx-auto lg:mx-0">Earn crowns with every dollar spent. Redeem for free food, get exclusive deals, and celebrate your birthday like a King.</p>
<div class="flex flex-wrap gap-md justify-center lg:justify-start">
<button class="bg-primary text-on-primary font-button uppercase px-xl py-md rounded-full shadow-lg hover:bg-primary-container transition-colors">Sign Up Now</button>
<button class="bg-transparent border border-surface-variant text-surface-variant font-button uppercase px-xl py-md rounded-full hover:bg-surface/10 transition-colors">Learn More</button>
</div>
</div>
<div class="relative z-10 lg:w-1/3 flex justify-center">
<div class="bg-primary rounded-2xl p-md toasted-shadow rotate-6 hover:rotate-0 transition-transform duration-500 cursor-pointer">
<div class="border-2 border-dashed border-white/30 rounded-xl p-md flex flex-col items-center gap-base">
<span class="material-symbols-outlined text-[64px] text-white" style="font-variation-settings: 'FILL' 1;">workspace_premium</span>
<span class="font-display-lg-mobile text-white">500</span>
<span class="font-label-lg text-white/80 uppercase">Crowns Balance</span>
</div>
</div>
</div>
</div>
</div>
</section>
</main>
<!-- Footer -->
<footer class="bg-surface-container-highest w-full py-xl">
<div class="grid grid-cols-1 md:grid-cols-4 gap-gutter px-margin-desktop max-w-[1280px] mx-auto">
<div class="flex flex-col gap-md">
<span class="font-headline-sm text-headline-sm text-on-surface font-extrabold uppercase">BURGER KING</span>
<p class="font-body-md text-on-surface-variant">Bringing the flame-grilled flavor to your neighborhood since 1954.</p>
<div class="flex gap-sm">
<a class="w-10 h-10 rounded-full bg-on-surface flex items-center justify-center text-surface hover:bg-primary transition-colors" href="#">
<span class="material-symbols-outlined text-[20px]">public</span>
</a>
<a class="w-10 h-10 rounded-full bg-on-surface flex items-center justify-center text-surface hover:bg-primary transition-colors" href="#">
<span class="material-symbols-outlined text-[20px]">thumb_up</span>
</a>
<a class="w-10 h-10 rounded-full bg-on-surface flex items-center justify-center text-surface hover:bg-primary transition-colors" href="#">
<span class="material-symbols-outlined text-[20px]">play_circle</span>
</a>
</div>
</div>
<div class="flex flex-col gap-sm">
<h4 class="font-label-lg uppercase text-on-surface mb-xs">Quick Links</h4>
<a class="font-body-md text-on-surface-variant hover:text-primary hover:underline transition-colors" href="#">Privacy Policy</a>
<a class="font-body-md text-on-surface-variant hover:text-primary hover:underline transition-colors" href="#">Terms of Service</a>
<a class="font-body-md text-on-surface-variant hover:text-primary hover:underline transition-colors" href="#">Accessibility</a>
<a class="font-body-md text-on-surface-variant hover:text-primary hover:underline transition-colors" href="#">Contact Us</a>
</div>
<div class="flex flex-col gap-sm">
<h4 class="font-label-lg uppercase text-on-surface mb-xs">Operations</h4>
<a class="font-body-md text-on-surface-variant hover:text-primary hover:underline transition-colors" href="#">Store Locator</a>
<a class="font-body-md text-on-surface-variant hover:text-primary hover:underline transition-colors" href="#">Download App</a>
<a class="font-body-md text-on-surface-variant hover:text-primary hover:underline transition-colors" href="#">Franchising</a>
<a class="font-body-md text-on-surface-variant hover:text-primary hover:underline transition-colors" href="#">Nutrition Info</a>
</div>
<div class="flex flex-col gap-md">
<h4 class="font-label-lg uppercase text-on-surface mb-xs">Get the App</h4>
<p class="font-body-md text-on-surface-variant text-sm">Download for exclusive mobile-only deals and faster ordering.</p>
<div class="flex flex-col gap-xs">
<button class="bg-on-surface text-surface flex items-center justify-center gap-sm px-md py-sm rounded-lg hover:bg-primary transition-colors">
<span class="material-symbols-outlined">apps</span>
<span class="font-button text-xs uppercase">App Store</span>
</button>
<button class="bg-on-surface text-surface flex items-center justify-center gap-sm px-md py-sm rounded-lg hover:bg-primary transition-colors">
<span class="material-symbols-outlined">google_chat</span>
<span class="font-button text-xs uppercase">Google Play</span>
</button>
</div>
</div>
</div>
<div class="mt-xl pt-lg border-t border-on-surface/10 max-w-[1280px] mx-auto px-margin-desktop">
<p class="font-body-md text-body-md text-on-surface-variant text-center opacity-60">
                TM &amp; Copyright 2024 Burger King Company LLC. All Rights Reserved.
            </p>
</div>
</footer>
<script>
        // Simple scroll effect for the header
        window.addEventListener('scroll', () => {
            const nav = document.querySelector('nav');
            if (window.scrollY > 50) {
                nav.classList.add('shadow-xl', 'bg-surface/95', 'backdrop-blur-sm');
            } else {
                nav.classList.remove('shadow-xl', 'bg-surface/95', 'backdrop-blur-sm');
            }
        });

        // Add interaction to buttons
        document.querySelectorAll('button').forEach(btn => {
            btn.addEventListener('mousedown', () => {
                btn.style.transform = 'scale(0.95)';
            });
            btn.addEventListener('mouseup', () => {
                btn.style.transform = 'scale(1.05)';
            });
            btn.addEventListener('mouseleave', () => {
                btn.style.transform = '';
            });
        });
    </script>


</body></html>`;
