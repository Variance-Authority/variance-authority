package dev.varianceauthority.jvm.junit;

import java.util.ArrayDeque;
import java.util.Collections;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.ServiceConfigurationError;
import java.util.ServiceLoader;
import java.util.Set;
import java.util.WeakHashMap;
import java.util.stream.Collectors;

import org.junit.platform.engine.ConfigurationParameters;
import org.junit.platform.engine.DiscoveryFilter;
import org.junit.platform.engine.DiscoverySelector;
import org.junit.platform.engine.FilterResult;
import org.junit.platform.engine.TestDescriptor;
import org.junit.platform.engine.TestEngine;
import org.junit.platform.engine.UniqueId;
import org.junit.platform.engine.discovery.ClassNameFilter;
import org.junit.platform.engine.discovery.ClassSelector;
import org.junit.platform.engine.discovery.ClasspathRootSelector;
import org.junit.platform.engine.discovery.MethodSelector;
import org.junit.platform.engine.discovery.PackageNameFilter;
import org.junit.platform.engine.discovery.PackageSelector;
import org.junit.platform.engine.support.descriptor.ClassSource;
import org.junit.platform.launcher.EngineFilter;
import org.junit.platform.launcher.LauncherDiscoveryListener;
import org.junit.platform.launcher.LauncherDiscoveryRequest;
import org.junit.platform.launcher.PostDiscoveryFilter;
import org.junit.platform.launcher.TestIdentifier;
import org.junit.platform.launcher.TestPlan;

/** Carries the engine's class inventory from discovery into its matching execution plan. */
public final class WholeClassScope implements LauncherDiscoveryListener, PostDiscoveryFilter {
  private static final FilterResult INCLUDED = FilterResult.included("Variance observes the class inventory");
  private static final ThreadLocal<Deque<Discovery>> DISCOVERING = ThreadLocal.withInitial(ArrayDeque::new);
  private static final Map<ConfigurationParameters, Map<UniqueId, Set<UniqueId>>> DISCOVERED = new WeakHashMap<>();

  @Override
  public void launcherDiscoveryStarted(LauncherDiscoveryRequest request) {
    DISCOVERING.get().push(new Discovery(request));
  }

  @Override
  public FilterResult apply(TestDescriptor descriptor) {
    Discovery active = DISCOVERING.get().peek();
    if (active != null) active.observe(descriptor);
    return INCLUDED;
  }

  @Override
  public void launcherDiscoveryFinished(LauncherDiscoveryRequest request) {
    Deque<Discovery> stack = DISCOVERING.get();
    Discovery finished = stack.poll();
    if (stack.isEmpty()) DISCOVERING.remove();
    if (finished == null || finished.request != request) return;

    // JUnit carries this request's parameters into TestPlan. A launcher may
    // rediscover the same request before executing it. Differing inventories
    // leave the class scope unproved.
    ConfigurationParameters parameters = request.getConfigurationParameters();
    synchronized (DISCOVERED) {
      DISCOVERED.merge(parameters, finished.classes,
          (prior, next) -> prior.equals(next) ? prior : Collections.emptyMap());
    }
  }

  static Set<UniqueId> wholeClasses(TestPlan plan) {
    Map<UniqueId, Set<UniqueId>> inventory;
    synchronized (DISCOVERED) {
      inventory = DISCOVERED.getOrDefault(plan.getConfigurationParameters(), Collections.emptyMap());
    }
    Set<UniqueId> whole = new HashSet<>();
    for (TestIdentifier root : plan.getRoots()) {
      for (TestIdentifier cls : plan.getChildren(root)) {
        Set<UniqueId> expected = inventory.get(cls.getUniqueIdObject());
        if (expected == null || expected.isEmpty()) continue;
        Set<UniqueId> present = plan.getDescendants(cls).stream()
            .map(TestIdentifier::getUniqueIdObject).collect(Collectors.toSet());
        if (present.containsAll(expected)) whole.add(cls.getUniqueIdObject());
      }
    }
    return whole;
  }

  private static final class Discovery {
    final LauncherDiscoveryRequest request;
    final Map<UniqueId, Set<UniqueId>> classes = new HashMap<>();
    final boolean allClasses;
    final Set<String> wholeClasses = new HashSet<>();

    Discovery(LauncherDiscoveryRequest request) {
      this.request = request;
      List<DiscoverySelector> selectors = request.getSelectorsByType(DiscoverySelector.class);
      boolean classFilters = retainsRegisteredEngines(request)
          && request.getFiltersByType(DiscoveryFilter.class).stream()
              .allMatch(filter -> filter instanceof ClassNameFilter || filter instanceof PackageNameFilter);
      allClasses = classFilters && selectors.stream().allMatch(Discovery::wholeSelector);
      if (!classFilters || allClasses) return;

      // Tooling can request one entire class and a method of another in the same plan.
      Set<String> narrowed = new HashSet<>();
      try {
        for (DiscoverySelector selector : selectors) {
          if (selector instanceof MethodSelector) {
            narrowed.add(topLevel(((MethodSelector) selector).getJavaClass()).getName());
          } else if (selector instanceof ClassSelector) {
            Class<?> type = ((ClassSelector) selector).getJavaClass();
            if (topLevel(type) == type) wholeClasses.add(type.getName());
            else narrowed.add(topLevel(type).getName());
          } else if (!wholeSelector(selector)) {
            wholeClasses.clear();
            return;
          }
        }
      } catch (RuntimeException | LinkageError unavailable) {
        wholeClasses.clear();
      }
      wholeClasses.removeAll(narrowed);
    }

    /** A redundant filter leaves the registered platform engine inventory intact. */
    private static boolean retainsRegisteredEngines(LauncherDiscoveryRequest request) {
      List<EngineFilter> filters = request.getEngineFilters();
      if (filters.isEmpty()) return true;
      boolean found = false;
      try {
        for (TestEngine engine : ServiceLoader.load(TestEngine.class)) {
          found = true;
          if (filters.stream().anyMatch(filter -> filter.apply(engine).excluded())) return false;
        }
      } catch (RuntimeException | LinkageError | ServiceConfigurationError unavailable) {
        return false;
      }
      return found;
    }

    private static Class<?> topLevel(Class<?> type) {
      Class<?> enclosing = type.getEnclosingClass();
      return enclosing == null ? type : topLevel(enclosing);
    }

    private static boolean wholeSelector(DiscoverySelector selector) {
      if (selector instanceof ClassSelector) {
        try {
          return ((ClassSelector) selector).getJavaClass().getEnclosingClass() == null;
        } catch (RuntimeException | LinkageError unavailable) {
          return false;
        }
      }
      return selector instanceof ClasspathRootSelector || selector instanceof PackageSelector;
    }

    void observe(TestDescriptor descriptor) {
      if (!descriptor.isContainer() || !descriptor.getParent().map(TestDescriptor::isRoot).orElse(false)) return;
      ClassSource source = descriptor.getSource().filter(ClassSource.class::isInstance).map(ClassSource.class::cast).orElse(null);
      if (source == null || (!allClasses && !wholeClasses.contains(source.getClassName()))) return;
      UniqueId id = descriptor.getUniqueId();
      String engine = id.getEngineId().orElse("");
      if (!engine.equals("junit-jupiter") && !engine.equals("junit-vintage")) return;
      // The launcher visits a class before it applies post-discovery filters to
      // its children. Each possible test must still appear in the final plan.
      classes.put(id, descriptor.getDescendants().stream()
          .filter(child -> child.isTest() || child.mayRegisterTests())
          .map(TestDescriptor::getUniqueId).collect(Collectors.toSet()));
    }
  }
}
