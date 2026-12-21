from typing import List

from .property_builder import PropertySpec

_ETI_OSA = "Eti-Osa"
_MAINLAND = "Lagos Mainland"
_SURULERE = "Surulere"
_KOSOFE = "Kosofe"
_IKEJA = "Ikeja"


def _lagos(
    area: str,
    title: str,
    listing_type: str,
    property_type: str,
    price_ngn: int,
    rent_period: str,
    bedrooms: int,
    bathrooms: int,
    area_sqm: int,
    furnishing: str = "unfurnished",
    title_doc: str = "governors_consent",
    title_verified: bool = True,
    agent_id: str = "u-agent-3",
    landlord_id: str = "u-landlord-4",
    status: str = "published",
    is_featured: bool = False,
    floors: int = 1,
    city: str = _ETI_OSA,
) -> PropertySpec:
    return PropertySpec(
        state="Lagos",
        city=city,
        area=area,
        title=title,
        listing_type=listing_type,
        property_type=property_type,
        price_ngn=price_ngn,
        rent_period=rent_period,
        bedrooms=bedrooms,
        bathrooms=bathrooms,
        area_sqm=area_sqm,
        furnishing=furnishing,
        title_document_type=title_doc,
        title_verified=title_verified,
        agent_id=agent_id,
        landlord_id=landlord_id,
        status=status,
        is_featured=is_featured,
        floors=floors,
    )


LAGOS_SPECS: List[PropertySpec] = [
    # --- Lekki Phase 1 (7) ---
    _lagos("Lekki Phase 1", "Admiralty Annex Serviced Studio", "shortlet", "studio", 420_000, "monthly", 1, 1, 48, "furnished", "governors_consent", True, "u-agent-3", "u-landlord-1"),
    _lagos("Lekki Phase 1", "Marwa Road 1-Bed Loft Apartment", "rent", "apartment", 3_800_000, "yearly", 1, 1, 78, "semi_furnished", "governors_consent", True, "u-agent-1", "u-landlord-1"),
    _lagos("Lekki Phase 1", "Durosinmi Etti 2-Bed Flat", "rent", "apartment", 7_500_000, "yearly", 2, 2, 130, "unfurnished", "governors_consent", True, "u-agent-3", "u-landlord-1"),
    _lagos("Lekki Phase 1", "Fola Osibo 3-Bed Family Flat", "rent", "apartment", 12_500_000, "yearly", 3, 3, 185, "semi_furnished", "c_of_o", True, "u-agent-1", "u-landlord-1", is_featured=True),
    _lagos("Lekki Phase 1", "Bisola Durosinmi 2-Bed Off-Plan", "off_plan", "apartment", 29_500_000, "one_time", 2, 2, 135, "unfurnished", "governors_consent", True, "u-agent-3", "u-landlord-1"),
    _lagos("Lekki Phase 1", "Freedom Way Boutique Office Suite", "commercial", "commercial_space", 16_000_000, "yearly", 0, 2, 160, "semi_furnished", "governors_consent", True, "u-agent-1", "u-landlord-1"),
    _lagos("Lekki Phase 1", "Emma Abimbola 3-Bed Terrace Home", "buy", "terrace", 48_500_000, "one_time", 3, 3, 210, "semi_furnished", "governors_consent", True, "u-agent-1", "u-landlord-1", floors=2, is_featured=True),

    # --- Ikate (6) ---
    _lagos("Ikate", "Ikate Elegushi Compact Studio Flat", "rent", "studio", 1_650_000, "yearly", 1, 1, 45, "unfurnished", "governors_consent", True, "u-agent-3", "u-landlord-4"),
    _lagos("Ikate", "Kushenla Road 2-Bed Residence", "rent", "apartment", 4_800_000, "yearly", 2, 2, 118, "unfurnished", "governors_consent", True, "u-agent-3", "u-landlord-4"),
    _lagos("Ikate", "Chisco 3-Bed Terrace Duplex", "rent", "terrace", 9_200_000, "yearly", 3, 3, 190, "semi_furnished", "governors_consent", True, "u-agent-1", "u-landlord-1", floors=2),
    _lagos("Ikate", "Ikate Urban 2-Bed Starter Condo", "buy", "apartment", 34_000_000, "one_time", 2, 2, 120, "unfurnished", "governors_consent", True, "u-agent-3", "u-landlord-1"),
    _lagos("Ikate", "Spar Road Retail Corner Shop", "commercial", "commercial_space", 6_500_000, "yearly", 0, 1, 75, "unfurnished", "deed_of_assignment", True, "u-agent-6", "u-landlord-4"),
    _lagos("Ikate", "Elegushi 3-Bed Modern Terrace", "buy", "terrace", 46_000_000, "one_time", 3, 4, 215, "semi_furnished", "governors_consent", True, "u-agent-1", "u-landlord-1", floors=2),

    # --- Chevron (6) ---
    _lagos("Chevron", "Chevron Drive 1-Bed Mini Flat", "rent", "apartment", 1_900_000, "yearly", 1, 1, 62, "unfurnished", "governors_consent", True, "u-agent-3", "u-landlord-4"),
    _lagos("Chevron", "Orchid Axis 2-Bed Serviced Flat", "rent", "apartment", 3_600_000, "yearly", 2, 2, 110, "semi_furnished", "governors_consent", True, "u-agent-3", "u-landlord-4"),
    _lagos("Chevron", "Twin Lakes Gatehouse 3-Bed Flat", "buy", "apartment", 31_000_000, "one_time", 3, 3, 155, "unfurnished", "governors_consent", True, "u-agent-3", "u-landlord-1"),
    _lagos("Chevron", "Chevron 450m² Sand-Filled Plot", "land", "land_plot", 36_000_000, "one_time", 0, 0, 450, "unfurnished", "governors_consent", True, "u-agent-1", "u-landlord-1"),
    _lagos("Chevron", "Northern Foreshore Annex 3-Bed", "buy", "terrace", 44_500_000, "one_time", 3, 3, 200, "unfurnished", "governors_consent", True, "u-agent-6", "u-landlord-1", floors=2),
    _lagos("Chevron", "Chevron Plaza Workhub Suite", "commercial", "commercial_space", 4_200_000, "yearly", 0, 1, 68, "semi_furnished", "deed_of_assignment", True, "u-agent-3", "u-landlord-4"),

    # --- Ajah (7) ---
    _lagos("Ajah", "Sangotedo Self-Contain Studio", "rent", "studio", 550_000, "yearly", 1, 1, 34, "unfurnished", "deed_of_assignment", True, "u-agent-3", "u-landlord-4"),
    _lagos("Ajah", "Badore Road 1-Bed Mini Flat", "rent", "apartment", 950_000, "yearly", 1, 1, 56, "unfurnished", "deed_of_assignment", True, "u-agent-3", "u-landlord-4"),
    _lagos("Ajah", "Abraham Adesanya 2-Bed Flat", "rent", "apartment", 1_850_000, "yearly", 2, 2, 105, "unfurnished", "governors_consent", True, "u-agent-6", "u-landlord-4"),
    _lagos("Ajah", "Ado Road 3-Bed Family Terrace", "buy", "terrace", 24_500_000, "one_time", 3, 3, 180, "unfurnished", "governors_consent", True, "u-agent-3", "u-landlord-4", floors=2, is_featured=True),
    _lagos("Ajah", "Ogombo 500m² Gated Estate Plot", "land", "land_plot", 14_500_000, "one_time", 0, 0, 500, "unfurnished", "gazette", True, "u-agent-3", "u-landlord-4"),
    _lagos("Ajah", "Thomas Estate 3-Bed Bungalow", "buy", "detached_house", 29_000_000, "one_time", 3, 3, 240, "semi_furnished", "c_of_o", True, "u-agent-3", "u-landlord-4"),
    _lagos("Ajah", "Ajah Jubilee 4-Bed Semi-Detached", "buy", "duplex", 42_000_000, "one_time", 4, 4, 280, "unfurnished", "governors_consent", True, "u-agent-1", "u-landlord-1", floors=2),

    # --- VGC (5) ---
    _lagos("VGC", "VGC Courtyard 1-Bed Guest Suite", "rent", "apartment", 2_400_000, "yearly", 1, 1, 70, "semi_furnished", "c_of_o", True, "u-agent-3", "u-landlord-1"),
    _lagos("VGC", "VGC Canal Walk 3-Bed Apartment", "rent", "apartment", 6_800_000, "yearly", 3, 3, 175, "unfurnished", "c_of_o", True, "u-agent-1", "u-landlord-1"),
    _lagos("VGC", "Ikota-VGC Link Commercial Wing", "commercial", "commercial_space", 8_500_000, "yearly", 0, 2, 120, "unfurnished", "governors_consent", True, "u-agent-3", "u-landlord-1"),
    _lagos("VGC", "VGC Parkside 3-Bed Terrace", "buy", "terrace", 47_500_000, "one_time", 3, 4, 220, "semi_furnished", "c_of_o", True, "u-agent-1", "u-landlord-1", floors=2),
    _lagos("VGC", "VGC Garden 4-Bed Duplex Lease", "rent", "duplex", 14_000_000, "yearly", 4, 4, 310, "unfurnished", "c_of_o", True, "u-agent-1", "u-landlord-1", floors=2, status="reserved"),

    # --- Oniru (4) ---
    _lagos("Oniru", "Oniru Royal 1-Bed Shortlet Suite", "shortlet", "apartment", 350_000, "monthly", 1, 1, 64, "furnished", "governors_consent", True, "u-agent-1", "u-landlord-1"),
    _lagos("Oniru", "Palace Road 2-Bed Executive Flat", "rent", "apartment", 8_800_000, "yearly", 2, 2, 130, "semi_furnished", "governors_consent", True, "u-agent-1", "u-landlord-1"),
    _lagos("Oniru", "Oniru Beachside 1-Bed Off-Plan", "off_plan", "apartment", 38_000_000, "one_time", 1, 2, 85, "semi_furnished", "governors_consent", True, "u-agent-1", "u-landlord-1"),
    _lagos("Oniru", "Water Corporation 3-Bed Lease", "rent", "apartment", 15_500_000, "yearly", 3, 3, 195, "furnished", "c_of_o", True, "u-agent-3", "u-landlord-1"),

    # --- Victoria Island (4) ---
    _lagos("Victoria Island", "Kofo Abayomi Boutique Shortlet", "shortlet", "studio", 300_000, "nightly", 1, 1, 54, "furnished", "c_of_o", True, "u-agent-1", "u-landlord-1"),
    _lagos("Victoria Island", "Dideolu Estate 2-Bed Residence", "rent", "apartment", 11_000_000, "yearly", 2, 2, 140, "semi_furnished", "c_of_o", True, "u-agent-1", "u-landlord-1"),
    _lagos("Victoria Island", "Adeola Odeku Shared Studio Office", "commercial", "commercial_space", 12_000_000, "yearly", 0, 2, 110, "furnished", "governors_consent", True, "u-agent-1", "u-landlord-1"),
    _lagos("Victoria Island", "1004 Estate Renovated 3-Bed Flat", "rent", "apartment", 18_500_000, "yearly", 3, 3, 180, "furnished", "c_of_o", True, "u-agent-1", "u-landlord-1", is_featured=True),

    # --- Ikoyi (3 - rent/shortlet/commercial ONLY to preserve 5-bed buy <= 550M invariant) ---
    _lagos("Ikoyi", "Awolowo Road 1-Bed Serviced Loft", "shortlet", "apartment", 480_000, "monthly", 1, 1, 68, "furnished", "c_of_o", True, "u-agent-1", "u-landlord-1"),
    _lagos("Ikoyi", "Parkview Estate 3-Bed Maisonette", "rent", "duplex", 22_000_000, "yearly", 3, 4, 240, "semi_furnished", "c_of_o", True, "u-agent-1", "u-landlord-1", floors=2),
    _lagos("Ikoyi", "Osborne Foreshore 4-Bed Terrace", "rent", "terrace", 35_000_000, "yearly", 4, 4, 300, "unfurnished", "governors_consent", True, "u-agent-1", "u-landlord-1", floors=2),

    # --- Banana Island (2 - executive rent/shortlet only) ---
    _lagos("Banana Island", "Lagoon View 2-Bed Guest Suite", "shortlet", "apartment", 650_000, "monthly", 2, 2, 120, "furnished", "c_of_o", True, "u-agent-1", "u-landlord-1"),
    _lagos("Banana Island", "Ocean Parade 3-Bed Serviced Flat", "rent", "apartment", 45_000_000, "yearly", 3, 4, 260, "furnished", "governors_consent", True, "u-agent-1", "u-landlord-1"),

    # --- Yaba (6, Mainland) ---
    _lagos("Yaba", "Sabo Self-Contain Studio Room", "rent", "studio", 450_000, "yearly", 1, 1, 32, "unfurnished", "deed_of_assignment", True, "u-agent-3", "u-landlord-4", city=_MAINLAND),
    _lagos("Yaba", "Alagomeji 1-Bed Tech-Hub Flat", "rent", "apartment", 950_000, "yearly", 1, 1, 54, "unfurnished", "deed_of_assignment", True, "u-agent-3", "u-landlord-4", city=_MAINLAND, is_featured=True),
    _lagos("Yaba", "Herbert Macaulay 2-Bed Flat", "rent", "apartment", 1_750_000, "yearly", 2, 2, 95, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4", city=_MAINLAND),
    _lagos("Yaba", "Onike Tech Co-Working Suite", "commercial", "commercial_space", 2_800_000, "yearly", 0, 2, 82, "semi_furnished", "deed_of_assignment", True, "u-agent-6", "u-landlord-4", city=_MAINLAND),
    _lagos("Yaba", "Abule-Oja 3-Bed Urban Apartment", "rent", "apartment", 3_400_000, "yearly", 3, 3, 140, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4", city=_MAINLAND),
    _lagos("Ebute Metta", "Ebute-Metta 2-Bed Starter Home", "buy", "apartment", 21_500_000, "one_time", 2, 2, 110, "unfurnished", "governors_consent", True, "u-agent-3", "u-landlord-4", city=_MAINLAND),

    # --- Surulere (6) ---
    _lagos("Surulere", "Shitta Roundabout Studio Flat", "rent", "studio", 500_000, "yearly", 1, 1, 36, "unfurnished", "deed_of_assignment", True, "u-agent-3", "u-landlord-4", city=_SURULERE),
    _lagos("Surulere", "Bode Thomas 1-Bed Mini Flat", "rent", "apartment", 1_200_000, "yearly", 1, 1, 58, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4", city=_SURULERE),
    _lagos("Surulere", "Adeniran Ogunsanya 2-Bed Flat", "rent", "apartment", 2_400_000, "yearly", 2, 2, 108, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4", city=_SURULERE),
    _lagos("Surulere", "Aguda 3-Bed Family Flat", "rent", "apartment", 3_500_000, "yearly", 3, 3, 145, "semi_furnished", "governors_consent", True, "u-agent-3", "u-landlord-4", city=_SURULERE),
    _lagos("Surulere", "Bode Thomas High-Street Showroom", "commercial", "commercial_space", 7_200_000, "yearly", 0, 2, 115, "unfurnished", "c_of_o", True, "u-agent-6", "u-landlord-4", city=_SURULERE),
    _lagos("Surulere", "Iponri Renovated 3-Bed Flat", "buy", "apartment", 28_000_000, "one_time", 3, 3, 150, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4", city=_SURULERE),

    # --- Gbagada (6, Kosofe) ---
    _lagos("Gbagada", "Ifako Gbagada Compact Studio", "rent", "studio", 650_000, "yearly", 1, 1, 38, "unfurnished", "deed_of_assignment", True, "u-agent-3", "u-landlord-4", city=_KOSOFE),
    _lagos("Gbagada", "Medina Estate 1-Bed Flat", "rent", "apartment", 1_450_000, "yearly", 1, 1, 60, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4", city=_KOSOFE),
    _lagos("Gbagada", "Gbagada Phase 2 2-Bed Apartment", "rent", "apartment", 2_900_000, "yearly", 2, 2, 112, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4", city=_KOSOFE),
    _lagos("Gbagada", "Soluyi 3-Bed Contemporary Flat", "rent", "apartment", 4_500_000, "yearly", 3, 3, 150, "semi_furnished", "governors_consent", True, "u-agent-1", "u-landlord-4", city=_KOSOFE),
    _lagos("Gbagada", "Millennium Estate 3-Bed Terrace", "buy", "terrace", 39_500_000, "one_time", 3, 3, 195, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4", city=_KOSOFE, floors=2),
    _lagos("Gbagada", "Gbagada Expressway Office Bay", "commercial", "commercial_space", 5_400_000, "yearly", 0, 2, 96, "unfurnished", "governors_consent", True, "u-agent-6", "u-landlord-4", city=_KOSOFE),

    # --- Ikeja GRA (5, Ikeja) ---
    _lagos("Ikeja GRA", "Joel Ogunnaike 1-Bed Shortlet", "shortlet", "apartment", 320_000, "monthly", 1, 1, 58, "furnished", "c_of_o", True, "u-agent-1", "u-landlord-1", city=_IKEJA),
    _lagos("Ikeja GRA", "Isaac John 2-Bed Garden Flat", "rent", "apartment", 6_500_000, "yearly", 2, 2, 130, "semi_furnished", "c_of_o", True, "u-agent-1", "u-landlord-1", city=_IKEJA),
    _lagos("Ikeja GRA", "Sobo Arobiodu 3-Bed Terrace", "rent", "terrace", 11_500_000, "yearly", 3, 3, 210, "unfurnished", "c_of_o", True, "u-agent-1", "u-landlord-1", city=_IKEJA, floors=2),
    _lagos("Ikeja GRA", "Oduduwa Crescent Clinic Suite", "commercial", "commercial_space", 14_500_000, "yearly", 0, 3, 180, "semi_furnished", "c_of_o", True, "u-agent-3", "u-landlord-1", city=_IKEJA),
    _lagos("Ikeja GRA", "Oba Dosunmu 3-Bed Corner Duplex", "buy", "duplex", 49_500_000, "one_time", 3, 4, 245, "semi_furnished", "c_of_o", False, "u-agent-1", "u-landlord-1", city=_IKEJA, floors=2, status="pending_review"),

    # --- Maryland (4, Ikeja) ---
    _lagos("Maryland", "Mende 1-Bed Modern Mini Flat", "rent", "apartment", 1_100_000, "yearly", 1, 1, 55, "unfurnished", "deed_of_assignment", True, "u-agent-3", "u-landlord-4", city=_IKEJA),
    _lagos("Maryland", "Shonibare Estate 2-Bed Flat", "rent", "apartment", 4_200_000, "yearly", 2, 2, 120, "semi_furnished", "c_of_o", True, "u-agent-3", "u-landlord-4", city=_IKEJA),
    _lagos("Maryland", "Anthony-Maryland 3-Bed Apartment", "buy", "apartment", 27_500_000, "one_time", 3, 3, 155, "unfurnished", "governors_consent", True, "u-agent-3", "u-landlord-4", city=_IKEJA),
    _lagos("Maryland", "Mobolaji Bank Anthony Retail Unit", "commercial", "commercial_space", 9_000_000, "yearly", 0, 2, 130, "unfurnished", "c_of_o", True, "u-agent-6", "u-landlord-4", city=_IKEJA),

    # --- Magodo Phase 2 (5, Kosofe) ---
    _lagos("Magodo Phase 2", "Shangisha 1-Bed Gatehouse Flat", "rent", "apartment", 1_300_000, "yearly", 1, 1, 58, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4", city=_KOSOFE),
    _lagos("Magodo Phase 2", "CMD Road 2-Bed Estate Flat", "rent", "apartment", 2_700_000, "yearly", 2, 2, 114, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4", city=_KOSOFE),
    _lagos("Magodo Phase 2", "Magodo Brooks 3-Bed Bungalow", "buy", "detached_house", 37_000_000, "one_time", 3, 3, 250, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4", city=_KOSOFE),
    _lagos("Magodo Phase 2", "Magodo 450m² Dry Residential Plot", "land", "land_plot", 32_500_000, "one_time", 0, 0, 450, "unfurnished", "c_of_o", True, "u-agent-1", "u-landlord-4", city=_KOSOFE),
    _lagos("Magodo Phase 2", "Bashiru Shittu 4-Bed Terrace", "buy", "terrace", 50_000_000, "one_time", 4, 4, 240, "semi_furnished", "c_of_o", True, "u-agent-1", "u-landlord-4", city=_KOSOFE, floors=2),

    # --- Ogudu (4, Kosofe) ---
    _lagos("Ogudu", "Ojota-Ogudu Self-Contain Studio", "rent", "studio", 600_000, "yearly", 1, 1, 35, "unfurnished", "deed_of_assignment", True, "u-agent-3", "u-landlord-4", city=_KOSOFE),
    _lagos("Ogudu", "Ogudu GRA 2-Bed Quiet Flat", "rent", "apartment", 2_500_000, "yearly", 2, 2, 110, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4", city=_KOSOFE),
    _lagos("Ogudu", "Ogudu Ori-Oke 3-Bed Flat", "buy", "apartment", 23_000_000, "one_time", 3, 3, 148, "unfurnished", "governors_consent", True, "u-agent-6", "u-landlord-4", city=_KOSOFE),
    _lagos("Ogudu", "Ogudu GRA 3-Bed Semi-Detached", "buy", "duplex", 45_000_000, "one_time", 3, 4, 225, "unfurnished", "c_of_o", False, "u-agent-3", "u-landlord-4", city=_KOSOFE, floors=2, status="draft"),
]
