"""The four dimensions every event and question has exactly one value on."""
from typing import Literal, get_args

Domain = Literal["health", "digital", "climate", "business", "government", "visual", "stage", "society"]
Role = Literal["speak", "advise", "host", "perform", "attend"]
Organizer = Literal["be_delegation", "other_delegation", "university", "association", "company", "culture"]
Tie = Literal["required", "wished", "not_asked"]

DOMAINS = {
    "health": "life sciences, biotech, medicine and health care",
    "digital": "software, AI, data, chips, telecom, security technology and space",
    "climate": "energy, climate, environment, ocean, water, agriculture and food science",
    "business": "industry, trade, logistics, ports, finance, real estate, tourism, hospitality and gastronomy",
    "government": "politics, public policy, law, diplomacy, defence and security",
    "visual": "visual arts, museums, heritage, design, fashion and architecture",
    "stage": "film, television, music, theater, dance and literature",
    "society": "education, language, history, philosophy, religion, social questions, media and sport",
}
ROLES = {
    "speak": "speaks, debates or moderates",
    "advise": "advises, coaches, mentors or judges",
    "host": "receives a visit or is a partner of the organizer",
    "perform": "performs or shows own work",
    "attend": "is a guest: dinner, reception, matchmaking or press",
}
ORGANIZERS = {
    "be_delegation": "a Flemish or Belgian government, embassy, trade mission, chamber of commerce or society abroad",
    "other_delegation": "the same for another country or region",
    "university": "a university, school, student group or alumni club",
    "association": "a professional or trade association, think tank, foundation or conference organizer",
    "company": "a company, incubator, accelerator or investor",
    "culture": "a museum, festival, theater, library or other cultural house",
}
TIES = {
    "required": "the question asks only for people with a tie to the organizer's country",
    "wished": "a tie is welcome and not needed",
    "not_asked": "the question says nothing about a tie",
}
for _names, _type in ((DOMAINS, Domain), (ROLES, Role), (ORGANIZERS, Organizer), (TIES, Tie)):
    assert tuple(_names) == get_args(_type)
