// b-1 Direct: a blackboard where agents leave messages for each other.
export function createBus(trace) {
  const messages = [];
  return {
    messages: messages,
    post: function (from, to, text) {
      messages.push({ from: from, to: to, text: text });
      trace.log('b1', from + ' → ' + to + ': ' + text);
    },
    inbox: function (agent) {
      return messages.filter(function (m) { return m.to === agent; })
        .map(function (m) { return { from: m.from, text: m.text }; });
    },
  };
}
