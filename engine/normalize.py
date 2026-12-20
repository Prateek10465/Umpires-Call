"""Canonical venue and team name normalization for renamed IPL grounds and franchises."""
from __future__ import annotations

VENUE_ALIASES: dict[str, str] = {
    "M Chinnaswamy Stadium, Bangalore": "M Chinnaswamy Stadium, Bengaluru",
    "M.Chinnaswamy Stadium": "M Chinnaswamy Stadium, Bengaluru",
    "Arun Jaitley Stadium": "Arun Jaitley Stadium, Delhi",
    "Feroz Shah Kotla, Delhi": "Arun Jaitley Stadium, Delhi",
    "Feroz Shah Kotla": "Arun Jaitley Stadium, Delhi",
    "Sardar Patel Stadium, Motera, Ahmedabad": "Narendra Modi Stadium, Ahmedabad",
    "Punjab Cricket Association Stadium, Mohali, Chandigarh": "IS Bindra Stadium, Mohali",
    "Punjab Cricket Association IS Bindra Stadium, Mohali, Chandigarh": "IS Bindra Stadium, Mohali",
    "Punjab Cricket Association IS Bindra Stadium, Mohali": "IS Bindra Stadium, Mohali",
    "Punjab Cricket Association Stadium, Mohali": "IS Bindra Stadium, Mohali",
    "Subrata Roy Sahara Stadium, Pune": "MCA Stadium, Pune",
    "Maharashtra Cricket Association Stadium, Pune": "MCA Stadium, Pune",
    "Maharashtra Cricket Association Stadium": "MCA Stadium, Pune",
    "Dr DY Patil Sports Academy": "Dr DY Patil Sports Academy, Navi Mumbai",
    "Dr DY Patil Sports Academy, Mumbai": "Dr DY Patil Sports Academy, Navi Mumbai",
    "Dr. Y.S. Rajasekhara Reddy ACA-VDCA Cricket Stadium": "ACA-VDCA Stadium, Visakhapatnam",
    "Dr. Y.S. Rajasekhara Reddy ACA-VDCA Cricket Stadium, Visakhapatnam": "ACA-VDCA Stadium, Visakhapatnam",
    "Andhra Cricket Association-Visakhapatnam District Cricket Association Stadium, Visakhapatnam": "ACA-VDCA Stadium, Visakhapatnam",
    "Rajiv Gandhi International Stadium, Uppal": "Rajiv Gandhi International Stadium, Hyderabad",
    "Rajiv Gandhi International Stadium": "Rajiv Gandhi International Stadium, Hyderabad",
    "MA Chidambaram Stadium": "MA Chidambaram Stadium, Chennai",
    "MA Chidambaram Stadium, Chepauk, Chennai": "MA Chidambaram Stadium, Chennai",
    "MA Chidambaram Stadium, Chepauk": "MA Chidambaram Stadium, Chennai",
    "Eden Gardens": "Eden Gardens, Kolkata",
    "Wankhede Stadium": "Wankhede Stadium, Mumbai",
    "Sawai Mansingh Stadium": "Sawai Mansingh Stadium, Jaipur",
    "Brabourne Stadium": "Brabourne Stadium, Mumbai",
    "Barabati Stadium": "Barabati Stadium, Cuttack",
    "Himachal Pradesh Cricket Association Stadium": "HPCA Stadium, Dharamsala",
    "Himachal Pradesh Cricket Association Stadium, Dharamsala": "HPCA Stadium, Dharamsala",
    "Holkar Cricket Stadium": "Holkar Cricket Stadium, Indore",
    "Green Park": "Green Park, Kanpur",
    "JSCA International Stadium Complex": "JSCA Stadium, Ranchi",
    "JSCA International Stadium Complex, Ranchi": "JSCA Stadium, Ranchi",
    "De Beers Diamond Oval": "Diamond Oval, Kimberley",
    "Buffalo Park": "Buffalo Park, East London",
}

TEAM_ALIASES: dict[str, str] = {
    "Royal Challengers Bangalore": "Royal Challengers Bengaluru",
    "Delhi Daredevils": "Delhi Capitals",
    "Kings XI Punjab": "Punjab Kings",
    "Rising Pune Supergiants": "Rising Pune Supergiant",
}


def canonical_venue(venue: str | None) -> str:
    if not venue:
        return ""
    v = venue.strip()
    return VENUE_ALIASES.get(v, v)


def canonical_team(team: str | None) -> str:
    if not team:
        return ""
    t = team.strip()
    return TEAM_ALIASES.get(t, t)
