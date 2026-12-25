// Prompts to start from on a build day. Each opens in Claude Code from the
// page, so it has to make sense in an empty folder. Under 5,000 characters.

const rules =
  "First make a new folder for this project and work in there. Get one small version working that I can see, then stop and show me how to open it. Tell me what you are doing in plain words.";

export const prompts = [
  {
    id: "idea",
    name: "Help me find an idea",
    about: "Claude asks, you answer, and you pick one together.",
    text: "I am at a Claude build day in Cape Town. I have a few hours to make something I can show in two minutes. Interview me, one question at a time, about what annoys me, what I enjoy and who I would like to make something for. After about five questions, suggest three small ideas I could finish today, and help me pick one. Don't write any code until I have picked. Then make a new folder for it and start with the smallest version that works.",
  },
  {
    id: "delight",
    name: "Delight",
    about: "Something surprising, beautiful or fun.",
    text: `I want to make something for a build day that makes people smile: a tiny game, a toy or a picture that moves, in one HTML file that opens in a browser. Ask me two questions about what I find funny or beautiful, then build it. ${rules}`,
  },
  {
    id: "breakthrough",
    name: "Breakthrough",
    about: "Something you couldn't have made before.",
    text: `There is something I have always wanted to make but didn't have the skills for. Ask me what it is, then help me cut it down to one part we can finish in a few hours and that still shows the idea. ${rules}`,
  },
  {
    id: "everyday",
    name: "Everyday",
    about: "Something that fixes a real problem in your life.",
    text: `I want to fix a small, real problem in my own week. Ask me about a task I repeat, a list I keep or something I always forget, then build the simplest tool that takes it off my hands. Use made-up data until I give you mine. ${rules}`,
  },
];

/** Opens Claude Code with the words filled in, not sent. Works once someone has used Claude Code on that computer. */
export const openInClaudeCode = (text: string) => `claude-cli://open?q=${encodeURIComponent(text)}`;
