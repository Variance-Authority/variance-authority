import { faste } from 'faste'

export const createDraftMachine = (server) => faste()
  .withPhases(['saved', 'unsaved', 'saving'])
  .withMessages(
    ['type', 'save', 'arrived', 'failed'])
  .withState({ text: '' })

  //:
  .on('type', (form, text) => //: type
    form.setState({ text })) //: type
  .on('type', ['saved'], (form) => //: saved:unsaved
    form.transitTo('unsaved')) //: saved:unsaved
  .on('save', ['unsaved'], (form) => { //: unsaved:saving
    const sent = form.state.text //: unsaved:saving
    form.transitTo('saving') //: unsaved:saving
    server.put(sent).then( //: put
      () => form.trigger('arrived', sent),
      () => form.trigger('failed'),
    )
  })
  .on('arrived', ['saving'], (form, sent) => //: arrived
    form.transitTo( //: arrived
      form.state.text === sent //: arrived
        ? 'saved' : 'unsaved')) //: arrived
  .on('failed', ['saving'], (form) => //: failed
    form.transitTo('unsaved')) //: failed
  //:

  .create()
  .start('saved')
