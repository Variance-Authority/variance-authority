import type { Machine, Server } from "./shapes";

export const listen = (machine: Machine, server: Server) => machine
  //:
  .on('type', (form, text) => //: write
    form.setState({ text })) //: write
  .on('type', ['saved'], (form) => //: type
    form.transitTo('unsaved')) //: type
  .on('save', ['unsaved'], (form) => { //: save
    const sent = form.state.text //: save
    form.transitTo('saving') //: save
    server.put(sent).then( //: save waits
      () => form.trigger('arrived', sent),
      () => form.trigger('failed'),
    )
  })
  .on('arrived', ['saving'], (form) => //: arrived
    form.transitTo('saved')) //: arrived
  .on('failed', ['saving'], (form) => //: failed
    form.transitTo('unsaved')) //: failed
  //:
