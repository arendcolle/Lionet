import { addDays, clock, longDate, polite, safe, weekday } from "./words.js";

// Two sentences per guest. `rests` are the numbers of the facts they rest on, `left` is what stays out and why.
const OWN = {
  "thibodeaux-arruda": {
    text: "Your authority is reinforcing its north quay to carry tower sections and nacelles from the 2028 season. You went with three of your board members to see how Ostend serves offshore wind, and I would be glad if the other guests could hear what you brought home from there.",
    rests: [1, 2],
  },
  amankwah: {
    text: "Your five-year capital plan reserves two berths at the eastern pier for crew transfer vessels. I would like the other guests to hear from a port that prepares to serve the turbines once they stand.",
    rests: [0, 1],
  },
  "vasquez-lindqvist": {
    text: "You said in August that your yard is fully booked until late 2028, and you have written that most quays built before 1980 cannot carry a modern tower section without costly work. Both decide what can be built from here, and I would be glad if the other guests could hear it from you.",
    rests: [0, 1],
  },
  "verstraeten-okafor": {
    text: "The first export cable reels reached your terminal in May. You learned the trade on the night shift in Zeebrugge, and it would please me to have a guest who knows the quays on both sides of the ocean.",
    rests: [1, 2],
  },
  "pimentel-declan": {
    text: "You oversaw the lift of the first transition piece at your terminal last summer. You have also said that the quay space can be found, while a crane of that size is booked two years ahead, and I would like the other guests to hear more of what the work asks in practice.",
    rests: [0, 1],
  },
  brathwaite: {
    text: "You know the finances of the Narrows Bay Port Corporation from six years in its budget office and now as deputy director. I would like to have someone with us who can say how a port pays for a quay.",
    rests: [0],
    left: "The grant application for a pier. I could not confirm it.",
  },
  "de-clercq": {
    text: "You ran terminals for eight years, and your firm now helps small ports work out whether wind cargo will pay for a new quay. I would be glad if the other guests could put that question to you.",
    rests: [0, 1],
    left: "That he was born in Bruges and worked in Flemish ports. No page I found says it, so ask him at the event.",
  },
  "oyelaran-shaw": {
    text: "Since March you have led ports and logistics at Greyseal Wind. You spent three earlier years with a marine contractor in Antwerp, and I would like to hear how the ports here look to someone who has worked in ours.",
    rests: [0, 1],
  },
  nakashima: {
    text: "You confirmed in November that both Northquay projects are on schedule, and your company is still in talks about a port for the second. I am also asking people who run and plan ports in this region, and I believe the conversation would serve you and them.",
    rests: [0, 1],
  },
  vandersmissen: {
    text: "Scheldemond will install sixty-two foundations over two summers, starting in 2027, and you lead that work from Boston. I would like the other guests to hear what it asks of a port.",
    rests: [0, 1],
  },
  "mbeki-sorensen": {
    text: "You signed the port agreement for Tern Ridge last April. You have said that such an agreement fails if the neighbours first read about it in the newspaper, and I would like that point to be heard by those who build and those who permit.",
    rests: [0, 1],
  },
  raghunathan: {
    text: "You have written that floating turbines need far more depth at the quay than fixed foundations ever will. I would like the people who plan the ports to hear that from the engineer who designs for it.",
    rests: [0, 1],
  },
  "desrosiers-nwosu": {
    text: "You speak for Greyseal Wind, and you were our guest at the autumn dinner on clean energy in 2024. It would please me to go on with that conversation, this time about ports.",
    rests: [0],
  },
  "ostrowski-bell": {
    text: "You said in September that your fund will stay mostly in solar. An investor who looks at ports from some distance will ask what the rest of us no longer ask, and I would value your questions.",
    rests: [0],
    left: "The stake in a cable yard. I could not confirm that the fund still holds it.",
  },
  "delacroix-hale": {
    text: "You hold the chair in ocean engineering at the Cranmere Institute, and you supervise a joint doctorate on quay loading with a laboratory in Ghent. I would be glad if the other guests could hear from you how a quay takes the weight of these parts.",
    rests: [0, 1],
    left: "Her review for the harbour authority in New Bedford. It rests on one source, and it is for them to mention.",
  },
  "van-hauwermeiren": {
    text: "Your measurements show the seabed moving faster around the foundations than the design assumed. I would like the people who plan these projects to hear that from you.",
    rests: [0, 1],
    left: "His doctorate from Ghent. No page I found says it.",
  },
  "iwuchukwu-brandt": {
    text: "Your group found that four of the seven berths it studied will not repay their cost from wind cargo alone. That finding belongs in this conversation, and I would like it to come from you.",
    rests: [0, 1],
  },
  "el-amin-castellanos": {
    text: "You lead the soil testing for the pier study, and you have written that under many New England quays lies loose fill that nobody has tested in fifty years. I would like those who own and plan the quays to hear what you find there.",
    rests: [0, 1],
  },
  "oduya-price": {
    text: "You have studied the New England fishing grounds for more than twenty years, and you have warned that fishing boats and wind vessels will compete for the same berths. I would like fishing to have a voice in this conversation, and I hope that it can be yours.",
    rests: [0, 1],
  },
  "pimentel-lucinda": {
    greeting: "Undersecretary Pimentel",
    text: "In October you announced the second round of state grants for quays, laydown yards and dredging tied to offshore wind. It would be an honour to have you with us when the people who build and run these ports talk about what comes next.",
    rests: [0, 1],
  },
  "achebe-fontaine": {
    text: "In 2024 planners from your four member towns spent a week in Zeebrugge to study how port land is leased. I would like to hear what held true when you came home.",
    rests: [0, 1],
  },
  marchetti: {
    text: "Your desk is the single point of contact for port and offshore wind permits in Rhode Island, and you told a hearing in September that permits now take eleven months. I am asking people who plan around that figure, and I would like them to hear how it looks from your side.",
    rests: [0, 1],
  },
  "lindgren-okonjo": {
    text: "In June you opened the public meeting on vessel routes, and your office will review the proposed ones between the lease areas and the ports. The other guests work at either end of those routes, and I would be glad to have you among them.",
    rests: [0, 1],
  },
  bellweather: {
    text: "You managed the first round of port grants before you moved to freight in July. I would like to hear from you what a port needs from the road and the rail behind it.",
    rests: [0, 1],
  },
  "arsenault-koh": {
    text: "You cover ports and offshore wind for the Ledger, and you reported from Ostend, where the turbines leave from a harbour that once mostly landed fish. The guests should be able to speak freely, so I would like to agree with you beforehand what may be quoted.",
    rests: [0, 1],
  },
  "ferreira-whitcomb": {
    text: "You write and edit The Quayside Letter, and I would like to have a journalist with us who knows this subject. The guests should be able to speak freely, so may we agree beforehand what may be quoted?",
    rests: [0],
    left: "The four thousand readers. Only the newsletter itself says so.",
  },
  "nyambura-holt": {
    text: "You once wrote of a port lease that it is a bet that the turbines arrive before the money runs out. I would like that doubt to be heard, and to agree with you beforehand what may be quoted.",
    rests: [0, 1],
  },
  "adebayo-claes": {
    text: "You have spent two years photographing the crews in New Bedford who now handle turbine parts. Most of my guests know these docks from plans and figures, and I would like them to meet someone who has stood there.",
    rests: [0],
    left: "That she was born in Ghent. It rests on one source, and she can tell it herself.",
  },
  marrowby: {
    text: "The Last Working Quay follows five harbours through a decade of change, and its fourth chapter is set among the crane drivers of Antwerp. I would like the people who are changing these harbours to hear what you saw there.",
    rests: [0, 1],
  },
  "brennan-matsuda": {
    text: "The poems in Slack Water return again and again to the piers of New London. I would like to have someone with us who looks at a harbour before it is a project.",
    rests: [0],
    left: "That she seldom travels in winter. I could not confirm it, but do offer to help with the journey.",
  },
};

const date_ = (iso) => weekday(iso).replace(" ", ", ");
const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);

export const own = (p) => OWN[p.id] ?? null;

// The date by which guests are asked to answer: three weeks before, or two days when the letter goes late.
export const answerBy = (brief, today) => {
  const usual = addDays(brief.date, -21);
  return usual > addDays(today, 6) ? usual : addDays(brief.date, -2);
};

// Returns the letter as paragraphs. `gap` marks what the user fills in once for all letters.
export function letter({ data, brief, today, type, to, sentOn }) {
  const event = data.event;
  const noun = event.title.split(" ")[0].toLowerCase();
  const about = lower(event.title);
  const when = `on ${date_(brief.date)} ${brief.date.slice(0, 4)}, at ${clock(brief.time).replace(" ", "\u00a0")}`;
  const stop = when.endsWith(".") ? "" : ".";
  const one = to.length === 1 ? to[0] : null;
  const greeting = `Dear ${one ? own(one)?.greeting ?? polite(one) : "[name of the guest]"},`;
  const answer = `by ${date_(answerBy(brief, today))}`;
  const place = { gap: "address", before: `The ${noun} is at `, after: "." };
  const sign = [{ gap: "signer" }, event.host_title];
  const subject = `${event.title}, ${event.city}, ${longDate(brief.date)}`;

  if (type === "reminder") {
    return {
      subject,
      greeting,
      body: [
        `On ${date_(sentOn)} I wrote to invite you to a ${about}, in ${event.city} ${when}${stop} I hope that you can be with us.`,
        `So that I can settle the places, may I ask for a word from you ${answer}, whichever way it falls?`,
      ],
      place: null,
      sign,
    };
  }
  if (type === "stage") {
    return {
      subject,
      greeting,
      body: [
        `May I invite you to speak at a ${about}, in ${event.city} ${when}? You would be one of ${data.event.on_stage === 4 ? "four" : data.event.on_stage} people on stage, before invited guests and the public.`,
        own(one)?.text,
        `May I ask for your answer ${answer}?`,
      ].filter(Boolean),
      place,
      sign,
    };
  }
  if (type === "group") {
    return {
      subject,
      greeting,
      body: [
        `It would give me great pleasure to welcome you to a ${about}, in ${event.city} ${when}${stop}`,
        event.on_stage
          ? "Four people who know these ports will speak, and a place in the front rows is kept for you. I am asking people who decide on these ports, study them, report on them or portray them."
          : "I am asking people who decide on these ports, study them, report on them or portray them.",
        `May I ask for your answer ${answer}?`,
      ],
      place,
      sign,
    };
  }
  return {
    subject,
    greeting,
    body: [
      `It would give me great pleasure to welcome you to a ${about}, in ${event.city} ${when}${stop}`,
      own(one)?.text,
      `May I ask for your answer ${answer}?`,
    ].filter(Boolean),
    place,
    sign,
  };
}

// The same letter as plain text, for the user's own mail. What was not filled in is left out.
export function plain(l, filled) {
  const place = l.place && filled.address ? `${l.place.before}${filled.address}${l.place.after} ` : "";
  const body = l.body.map((text, i) => (i === l.body.length - 1 ? place + text : text));
  const sign = [filled.signer, l.sign[1]].filter(Boolean).join("\n");
  return `${l.greeting}\n\n${body.join("\n\n")}\n\nYours sincerely,\n\n${sign}\n`;
}

export function html(l, filled) {
  const field = (name, label) => `<input class="gap" data-fill="${name}" aria-label="${label}" placeholder="${label}" value="${safe(filled[name])}" size="${Math.max(filled[name]?.length ?? 0, label.length)}">`;
  const place = l.place ? `${l.place.before}${field("address", "address, once for all")}${l.place.after} ` : "";
  const body = l.body.map((text, i) => `<p>${i === l.body.length - 1 ? place : ""}${safe(text)}</p>`).join("");
  return `<p>${safe(l.greeting)}</p>${body}<p>Yours sincerely,</p><p>${field("signer", "your name, once for all")}<br>${safe(l.sign[1])}</p>`;
}
