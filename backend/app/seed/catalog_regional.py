from typing import List

from .property_builder import PropertySpec


def _reg(
    state: str,
    city: str,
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
    title_doc: str = "c_of_o",
    title_verified: bool = True,
    agent_id: str = "u-agent-5",
    landlord_id: str = "u-landlord-3",
    status: str = "published",
    is_featured: bool = False,
    floors: int = 1,
) -> PropertySpec:
    return PropertySpec(
        state=state,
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


REGIONAL_SPECS: List[PropertySpec] = [
    # ================= RIVERS - PORT HARCOURT (18) =================
    # Old GRA (4)
    _reg("Rivers", "Port Harcourt", "Old GRA", "Forces Avenue 1-Bed Guest Loft", "rent", "apartment", 2_200_000, "yearly", 1, 1, 66, "semi_furnished", "c_of_o", True, "u-agent-5", "u-landlord-3"),
    _reg("Rivers", "Port Harcourt", "Old GRA", "Harley Street 2-Bed Garden Flat", "rent", "apartment", 4_800_000, "yearly", 2, 2, 130, "semi_furnished", "c_of_o", True, "u-agent-2", "u-landlord-2", is_featured=True),
    _reg("Rivers", "Port Harcourt", "Old GRA", "Old GRA Executive Office Suite", "commercial", "commercial_space", 9_500_000, "yearly", 0, 2, 150, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-2"),
    _reg("Rivers", "Port Harcourt", "Old GRA", "Ernest Ikoli 3-Bed Terrace Home", "buy", "terrace", 44_000_000, "one_time", 3, 4, 225, "semi_furnished", "c_of_o", True, "u-agent-5", "u-landlord-2", floors=2),

    # New GRA (4, Obio/Akpor)
    _reg("Rivers", "Obio/Akpor", "New GRA", "Tombia Extension 1-Bed Shortlet", "shortlet", "apartment", 310_000, "monthly", 1, 1, 56, "furnished", "c_of_o", True, "u-agent-5", "u-landlord-3"),
    _reg("Rivers", "Obio/Akpor", "New GRA", "Evo Road 2-Bed Serviced Flat", "rent", "apartment", 3_800_000, "yearly", 2, 2, 120, "semi_furnished", "c_of_o", True, "u-agent-5", "u-landlord-3"),
    _reg("Rivers", "Obio/Akpor", "New GRA", "Sani Abacha Road 3-Bed Flat", "buy", "apartment", 33_000_000, "one_time", 3, 3, 165, "unfurnished", "c_of_o", True, "u-agent-2", "u-landlord-2"),
    _reg("Rivers", "Obio/Akpor", "New GRA", "New GRA 4-Bed Detached Duplex", "buy", "duplex", 49_000_000, "one_time", 4, 4, 270, "semi_furnished", "c_of_o", True, "u-agent-5", "u-landlord-2", floors=2),

    # Peter Odili Road (4)
    _reg("Rivers", "Port Harcourt", "Peter Odili Road", "Abuloma Link 1-Bed Mini Flat", "rent", "apartment", 950_000, "yearly", 1, 1, 55, "unfurnished", "deed_of_assignment", True, "u-agent-5", "u-landlord-3"),
    _reg("Rivers", "Port Harcourt", "Peter Odili Road", "Odili Waterfront 2-Bed Flat", "rent", "apartment", 2_600_000, "yearly", 2, 2, 115, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-3"),
    _reg("Rivers", "Port Harcourt", "Peter Odili Road", "Odili Plaza Retail Showroom", "commercial", "commercial_space", 5_200_000, "yearly", 0, 2, 100, "unfurnished", "deed_of_assignment", True, "u-agent-6", "u-landlord-3"),
    _reg("Rivers", "Port Harcourt", "Peter Odili Road", "Odili Estate 3-Bed Bungalow", "buy", "detached_house", 28_500_000, "one_time", 3, 3, 230, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-3"),

    # Woji (3, Obio/Akpor)
    _reg("Rivers", "Obio/Akpor", "Woji", "Woji Estate Self-Contain Studio", "rent", "studio", 480_000, "yearly", 1, 1, 34, "unfurnished", "deed_of_assignment", True, "u-agent-5", "u-landlord-3"),
    _reg("Rivers", "Obio/Akpor", "Woji", "YKC Junction 2-Bed Apartment", "rent", "apartment", 1_700_000, "yearly", 2, 2, 102, "unfurnished", "deed_of_assignment", True, "u-agent-5", "u-landlord-3"),
    _reg("Rivers", "Obio/Akpor", "Woji", "Woji 465m² Beaconed Residential Plot", "land", "land_plot", 16_500_000, "one_time", 0, 0, 465, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-3"),

    # Rumuola (3, Obio/Akpor)
    _reg("Rivers", "Obio/Akpor", "Rumuola", "Rumuola Link Compact Studio", "rent", "studio", 420_000, "yearly", 1, 1, 32, "unfurnished", "deed_of_assignment", True, "u-agent-5", "u-landlord-3"),
    _reg("Rivers", "Obio/Akpor", "Rumuola", "Stadium Road 2-Bed Family Flat", "rent", "apartment", 1_500_000, "yearly", 2, 2, 98, "unfurnished", "deed_of_assignment", True, "u-agent-6", "u-landlord-3"),
    _reg("Rivers", "Obio/Akpor", "Rumuola", "Rumuola Commercial Hub Suite", "commercial", "commercial_space", 3_800_000, "yearly", 0, 2, 90, "unfurnished", "deed_of_assignment", True, "u-agent-5", "u-landlord-3"),

    # ================= OYO - IBADAN (16) =================
    # Bodija (4, Ibadan North)
    _reg("Oyo", "Ibadan North", "Bodija", "Old Bodija 1-Bed Scholar Flat", "rent", "apartment", 750_000, "yearly", 1, 1, 52, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-4"),
    _reg("Oyo", "Ibadan North", "Bodija", "Awolowo Avenue 2-Bed Flat", "rent", "apartment", 1_900_000, "yearly", 2, 2, 110, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-4", is_featured=True),
    _reg("Oyo", "Ibadan North", "Bodija", "Ashi Bodija 3-Bed Bungalow", "buy", "detached_house", 24_000_000, "one_time", 3, 3, 240, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-4"),
    _reg("Oyo", "Ibadan North", "Bodija", "New Bodija 4-Bed Family Duplex", "buy", "duplex", 41_000_000, "one_time", 4, 4, 275, "semi_furnished", "c_of_o", True, "u-agent-5", "u-landlord-4", floors=2),

    # Jericho GRA (3, Ibadan North-West)
    _reg("Oyo", "Ibadan North-West", "Jericho GRA", "Magazine Road 1-Bed Garden Flat", "rent", "apartment", 1_400_000, "yearly", 1, 1, 60, "semi_furnished", "c_of_o", True, "u-agent-5", "u-landlord-4"),
    _reg("Oyo", "Ibadan North-West", "Jericho GRA", "Onireke-Jericho 3-Bed Terrace", "rent", "terrace", 4_200_000, "yearly", 3, 3, 195, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-4", floors=2),
    _reg("Oyo", "Ibadan North-West", "Jericho GRA", "Jericho 550m² Corner Residential Plot", "land", "land_plot", 26_000_000, "one_time", 0, 0, 550, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-4"),

    # Akobo (3, Lagelu)
    _reg("Oyo", "Lagelu", "Akobo", "Bashorun-Akobo Self-Contain Room", "rent", "studio", 350_000, "yearly", 1, 1, 30, "unfurnished", "deed_of_assignment", True, "u-agent-5", "u-landlord-4"),
    _reg("Oyo", "Lagelu", "Akobo", "Akobo General 2-Bed Starter Flat", "rent", "apartment", 1_100_000, "yearly", 2, 2, 95, "unfurnished", "deed_of_assignment", True, "u-agent-6", "u-landlord-4"),
    _reg("Oyo", "Lagelu", "Akobo", "Akobo Ojurin 3-Bed Modern Bungalow", "buy", "detached_house", 17_500_000, "one_time", 3, 3, 210, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-4"),

    # Oluyole Estate (3, Ibadan South-West)
    _reg("Oyo", "Ibadan South-West", "Oluyole Estate", "Ring Road Annex Studio Shortlet", "shortlet", "studio", 300_000, "monthly", 1, 1, 42, "furnished", "c_of_o", True, "u-agent-5", "u-landlord-4"),
    _reg("Oyo", "Ibadan South-West", "Oluyole Estate", "Oluyole Main 3-Bed Family Flat", "rent", "apartment", 2_300_000, "yearly", 3, 3, 140, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-4"),
    _reg("Oyo", "Ibadan South-West", "Oluyole Estate", "Oluyole Commercial Showroom", "commercial", "commercial_space", 4_600_000, "yearly", 0, 2, 115, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-4"),

    # Alalubosa GRA (3, Ibadan South-West)
    _reg("Oyo", "Ibadan South-West", "Alalubosa GRA", "Alalubosa 2-Bed Quiet Apartment", "rent", "apartment", 2_800_000, "yearly", 2, 2, 122, "semi_furnished", "c_of_o", True, "u-agent-5", "u-landlord-4"),
    _reg("Oyo", "Ibadan South-West", "Alalubosa GRA", "Alalubosa 600m² Gated Plot", "land", "land_plot", 19_000_000, "one_time", 0, 0, 600, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-4"),
    _reg("Oyo", "Ibadan South-West", "Alalubosa GRA", "Alalubosa Lakeview 3-Bed Duplex", "buy", "duplex", 36_500_000, "one_time", 3, 4, 230, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-4", floors=2),

    # ================= OGUN (14) =================
    # Ibara GRA (4, Abeokuta South)
    _reg("Ogun", "Abeokuta South", "Ibara GRA", "Ibara Housing 1-Bed Annex Flat", "rent", "apartment", 700_000, "yearly", 1, 1, 52, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4"),
    _reg("Ogun", "Abeokuta South", "Ibara GRA", "Ibara GRA 2-Bed Executive Flat", "rent", "apartment", 1_850_000, "yearly", 2, 2, 110, "semi_furnished", "c_of_o", True, "u-agent-3", "u-landlord-4", is_featured=True),
    _reg("Ogun", "Abeokuta South", "Ibara GRA", "Quarry Link 3-Bed Family Bungalow", "buy", "detached_house", 21_000_000, "one_time", 3, 3, 235, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4"),
    _reg("Ogun", "Abeokuta South", "Ibara GRA", "Ibara Ridge 4-Bed Detached Duplex", "buy", "duplex", 37_500_000, "one_time", 4, 4, 260, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4", floors=2),

    # Oke-Mosan (4, Abeokuta South)
    _reg("Ogun", "Abeokuta South", "Oke-Mosan", "Presidential Blvd Studio Flat", "rent", "studio", 400_000, "yearly", 1, 1, 34, "unfurnished", "deed_of_assignment", True, "u-agent-3", "u-landlord-4"),
    _reg("Ogun", "Abeokuta South", "Oke-Mosan", "Secretariat Road 2-Bed Flat", "rent", "apartment", 1_350_000, "yearly", 2, 2, 100, "unfurnished", "c_of_o", True, "u-agent-6", "u-landlord-4"),
    _reg("Ogun", "Abeokuta South", "Oke-Mosan", "Kobape Corridor 500m² Plot", "land", "land_plot", 6_500_000, "one_time", 0, 0, 500, "unfurnished", "registered_survey", True, "u-agent-3", "u-landlord-4"),
    _reg("Ogun", "Abeokuta South", "Oke-Mosan", "Oke-Mosan Office & Clinic Wing", "commercial", "commercial_space", 3_200_000, "yearly", 0, 2, 95, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4"),

    # Mowe-Ofada (3, Obafemi Owode)
    _reg("Ogun", "Obafemi Owode", "Mowe-Ofada", "Mowe Corridor Self-Contain", "rent", "studio", 300_000, "yearly", 1, 1, 30, "unfurnished", "deed_of_assignment", True, "u-agent-6", "u-landlord-4"),
    _reg("Ogun", "Obafemi Owode", "Mowe-Ofada", "Ofada Estate 600m² Dry Plot", "land", "land_plot", 2_400_000, "one_time", 0, 0, 600, "unfurnished", "excision", True, "u-agent-3", "u-landlord-4"),
    _reg("Ogun", "Obafemi Owode", "Mowe-Ofada", "Mowe 2-Bed Off-Plan Bungalow", "off_plan", "detached_house", 12_500_000, "one_time", 2, 2, 145, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4"),

    # Sagamu Interchange (3, Shagamu)
    _reg("Ogun", "Shagamu", "Sagamu Interchange", "Interchange 650m² Logistics Plot", "land", "land_plot", 4_800_000, "one_time", 0, 0, 650, "unfurnished", "registered_survey", True, "u-agent-3", "u-landlord-4"),
    _reg("Ogun", "Shagamu", "Sagamu Interchange", "Expressway Warehouse & Depot Bay", "commercial", "commercial_space", 11_500_000, "yearly", 0, 2, 340, "unfurnished", "c_of_o", True, "u-agent-3", "u-landlord-4"),
    _reg("Ogun", "Shagamu", "Sagamu Interchange", "Sagamu 3-Bed Staff Bungalow", "buy", "detached_house", 14_000_000, "one_time", 3, 3, 195, "unfurnished", "deed_of_assignment", False, "u-agent-6", "u-landlord-4", status="changes_requested"),

    # ================= ENUGU (12) =================
    # Independence Layout (3, Enugu North)
    _reg("Enugu", "Enugu North", "Independence Layout", "Rangers Ave 1-Bed Executive Flat", "rent", "apartment", 1_600_000, "yearly", 1, 1, 62, "semi_furnished", "c_of_o", True, "u-agent-5", "u-landlord-3"),
    _reg("Enugu", "Enugu North", "Independence Layout", "Independence 3-Bed Family Flat", "rent", "apartment", 3_600_000, "yearly", 3, 3, 155, "semi_furnished", "c_of_o", True, "u-agent-5", "u-landlord-3", is_featured=True),
    _reg("Enugu", "Enugu North", "Independence Layout", "Independence 3-Bed Terrace Home", "buy", "terrace", 35_000_000, "one_time", 3, 4, 215, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-3", floors=2),

    # New Haven (3, Enugu North)
    _reg("Enugu", "Enugu North", "New Haven", "Chime Avenue Studio Apartment", "rent", "studio", 520_000, "yearly", 1, 1, 35, "unfurnished", "deed_of_assignment", True, "u-agent-5", "u-landlord-3"),
    _reg("Enugu", "Enugu North", "New Haven", "New Haven 2-Bed Urban Flat", "rent", "apartment", 1_450_000, "yearly", 2, 2, 102, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-3"),
    _reg("Enugu", "Enugu North", "New Haven", "New Haven Commercial Plaza Unit", "commercial", "commercial_space", 3_000_000, "yearly", 0, 2, 85, "unfurnished", "c_of_o", True, "u-agent-6", "u-landlord-3"),

    # GRA Enugu (3, Enugu North)
    _reg("Enugu", "Enugu North", "GRA Enugu", "Old GRA 2-Bed Serviced Suite", "rent", "apartment", 3_200_000, "yearly", 2, 2, 124, "furnished", "c_of_o", True, "u-agent-5", "u-landlord-3"),
    _reg("Enugu", "Enugu North", "GRA Enugu", "Ekulu GRA 500m² Corner Plot", "land", "land_plot", 22_500_000, "one_time", 0, 0, 500, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-3"),
    _reg("Enugu", "Enugu North", "GRA Enugu", "GRA Enugu 4-Bed Modern Duplex", "buy", "duplex", 45_500_000, "one_time", 4, 4, 265, "semi_furnished", "c_of_o", True, "u-agent-5", "u-landlord-3", floors=2),

    # Golf Estate (3, Enugu North)
    _reg("Enugu", "Enugu North", "Golf Estate", "Golf Estate 1-Bed Guest Loft", "shortlet", "apartment", 330_000, "monthly", 1, 1, 56, "furnished", "c_of_o", True, "u-agent-5", "u-landlord-3"),
    _reg("Enugu", "Enugu North", "Golf Estate", "Golf Course View 3-Bed Terrace", "rent", "terrace", 5_800_000, "yearly", 3, 3, 200, "semi_furnished", "c_of_o", True, "u-agent-5", "u-landlord-3", floors=2),
    _reg("Enugu", "Enugu North", "Golf Estate", "Golf Estate 3-Bed Off-Plan Home", "off_plan", "terrace", 29_500_000, "one_time", 3, 3, 195, "unfurnished", "c_of_o", True, "u-agent-5", "u-landlord-3", floors=2),

    # ================= KANO (12) =================
    # Nassarawa GRA (4, Nassarawa)
    _reg("Kano", "Nassarawa", "Nassarawa GRA", "Lafia Road 1-Bed Doctors Annex", "rent", "apartment", 950_000, "yearly", 1, 1, 56, "semi_furnished", "c_of_o", True, "u-agent-4", "u-landlord-3"),
    _reg("Kano", "Nassarawa", "Nassarawa GRA", "Nassarawa GRA 2-Bed Garden Flat", "rent", "apartment", 2_500_000, "yearly", 2, 2, 120, "semi_furnished", "c_of_o", True, "u-agent-4", "u-landlord-3", is_featured=True),
    _reg("Kano", "Nassarawa", "Nassarawa GRA", "Suleiman Crescent 3-Bed Bungalow", "buy", "detached_house", 27_000_000, "one_time", 3, 3, 250, "unfurnished", "c_of_o", True, "u-agent-4", "u-landlord-3"),
    _reg("Kano", "Nassarawa", "Nassarawa GRA", "Nassarawa GRA 4-Bed Family Villa", "buy", "villa", 46_000_000, "one_time", 4, 5, 310, "semi_furnished", "c_of_o", True, "u-agent-4", "u-landlord-3", floors=2),

    # Tarauni (4, Tarauni)
    _reg("Kano", "Tarauni", "Tarauni", "Tarauni Court Studio Room", "rent", "studio", 380_000, "yearly", 1, 1, 34, "unfurnished", "deed_of_assignment", True, "u-agent-4", "u-landlord-3"),
    _reg("Kano", "Tarauni", "Tarauni", "Tarauni 2-Bed Family Apartment", "rent", "apartment", 1_300_000, "yearly", 2, 2, 100, "unfurnished", "c_of_o", True, "u-agent-4", "u-landlord-3"),
    _reg("Kano", "Tarauni", "Tarauni", "Tarauni 500m² Fenced Plot", "land", "land_plot", 7_500_000, "one_time", 0, 0, 500, "unfurnished", "c_of_o", True, "u-agent-6", "u-landlord-3"),
    _reg("Kano", "Tarauni", "Tarauni", "Tarauni 3-Bed Courtyard Home", "buy", "detached_house", 18_500_000, "one_time", 3, 3, 210, "unfurnished", "c_of_o", True, "u-agent-4", "u-landlord-3"),

    # Bompai (4, Nassarawa)
    _reg("Kano", "Nassarawa", "Bompai", "Bompai Club 1-Bed Serviced Loft", "shortlet", "apartment", 350_000, "monthly", 1, 1, 58, "furnished", "c_of_o", True, "u-agent-4", "u-landlord-3"),
    _reg("Kano", "Nassarawa", "Bompai", "Bompai Trade Office Floor", "commercial", "commercial_space", 4_500_000, "yearly", 0, 2, 140, "unfurnished", "c_of_o", True, "u-agent-4", "u-landlord-3"),
    _reg("Kano", "Nassarawa", "Bompai", "Bompai 3-Bed Modern Terrace", "buy", "terrace", 31_000_000, "one_time", 3, 3, 200, "unfurnished", "c_of_o", True, "u-agent-4", "u-landlord-3", floors=2),
    _reg("Kano", "Nassarawa", "Bompai", "Bompai Logistics & Office Yard", "commercial", "commercial_space", 16_000_000, "yearly", 0, 3, 360, "unfurnished", "c_of_o", True, "u-agent-4", "u-landlord-3"),
]
