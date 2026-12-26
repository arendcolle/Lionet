"""The dimensions of the question sets: every question has exactly one value on each."""
from typing import Literal, get_args

Domain = Literal["health", "digital", "climate", "business", "government", "visual", "stage", "society"]
Role = Literal["speak", "advise", "host", "perform", "attend"]
Organizer = Literal["be_delegation", "other_delegation", "university", "association", "company", "culture"]
Tie = Literal["required", "wished", "not_asked"]
Country = Literal["not_set", "france", "uk", "germany", "netherlands", "south", "central", "africa", "asia"]
Who = Literal["not_set", "official", "founder", "maker", "expert", "leader"]
Language = Literal["en", "fr", "nl", "de", "es", "it"]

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
# The first question set was written before the country and the kind of person were dimensions.
NOT_SET = "the question has no value here yet"
COUNTRIES = {
    "not_set": NOT_SET,
    "france": "France",
    "uk": "the United Kingdom",
    "germany": "Germany",
    "netherlands": "the Netherlands",
    "south": "Spain, Italy or Portugal",
    "central": "Austria, Switzerland, Poland or Czechia",
    "africa": "South Africa",
    "asia": "Japan, India, South Korea or Singapore",
}
# The kind the question asks for. When two fit, the first in this order counts, so "founders and CEOs" is founder.
WHO = {
    "not_set": NOT_SET,
    "official": "holds public office or works for a government or public authority",
    "founder": "started a company or invests in companies",
    "maker": "makes or performs work of their own: artist, performer, writer, designer, architect, chef",
    "expert": "is asked for knowledge of a subject: researcher, professor, lawyer, adviser, journalist, specialist",
    "leader": "heads or manages an organization or a department of one",
}
LANGUAGES = {"en": "English", "fr": "French", "nl": "Dutch", "de": "German", "es": "Spanish", "it": "Italian"}
for _names, _type in ((DOMAINS, Domain), (ROLES, Role), (ORGANIZERS, Organizer), (TIES, Tie), (COUNTRIES, Country), (WHO, Who),
                      (LANGUAGES, Language)):
    assert tuple(_names) == get_args(_type)
