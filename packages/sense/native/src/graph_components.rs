//! The strongly connected components of a graph given as each node's targets:
//! nodes that reach each other, which is a cycle wherever there is more than
//! one. Tarjan's algorithm, without recursion.

// compass: variance-authority.reach.relations

pub(crate) struct Components {
    /// The component each node is in.
    pub(crate) of: Vec<usize>,
    /// Each component's nodes; a component comes after every one it reaches.
    pub(crate) members: Vec<Vec<usize>>,
}

pub(crate) fn components(next: &[Vec<usize>]) -> Components {
    const UNSEEN: usize = usize::MAX;
    let n = next.len();
    let (mut index, mut low) = (vec![UNSEEN; n], vec![0usize; n]);
    let (mut on, mut stack, mut counter) = (vec![false; n], Vec::new(), 0usize);
    let mut of = vec![UNSEEN; n];
    let mut members: Vec<Vec<usize>> = Vec::new();
    for start in 0..n {
        if index[start] != UNSEEN {
            continue;
        }
        let mut work: Vec<(usize, usize)> = vec![(start, 0)];
        index[start] = counter;
        low[start] = counter;
        counter += 1;
        stack.push(start);
        on[start] = true;
        while let Some(&mut (v, ref mut edge)) = work.last_mut() {
            if *edge < next[v].len() {
                let w = next[v][*edge];
                *edge += 1;
                if index[w] == UNSEEN {
                    index[w] = counter;
                    low[w] = counter;
                    counter += 1;
                    stack.push(w);
                    on[w] = true;
                    work.push((w, 0));
                } else if on[w] {
                    low[v] = low[v].min(index[w]);
                }
                continue;
            }
            work.pop();
            if let Some(&(u, _)) = work.last() {
                low[u] = low[u].min(low[v]);
            }
            if low[v] == index[v] {
                let mut closed = Vec::new();
                loop {
                    let w = stack.pop().expect("the component's root is on the stack");
                    on[w] = false;
                    of[w] = members.len();
                    closed.push(w);
                    if w == v {
                        break;
                    }
                }
                members.push(closed);
            }
        }
    }
    Components { of, members }
}

#[cfg(test)]
#[path = "graph_components_tests.rs"]
mod tests;
