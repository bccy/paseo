#import <QuartzCore/QuartzCore.h>
#import <React/RCTComponentViewFactory.h>
#import <React/RCTCustomPullToRefreshViewProtocol.h>
#import <React/RCTScrollViewComponentView.h>
#import <React/RCTViewComponentView.h>
#import <UIKit/UIKit.h>
#import <cmath>
#import <react/renderer/components/scrollview/ScrollViewProps.h>
#import <react/renderer/components/scrollview/ScrollViewShadowNode.h>

using namespace facebook::react;

namespace {
// Critically-damped spring matching team-machine's feed transition (stiffness: 225, damping: 30, mass: 1):
// zeta = 30 / (2 * sqrt(225)) = 1.0, omega = sqrt(225 / 1) = 15.0 rad/s (~350-400ms settle, zero overshoot).
constexpr CGFloat kGlideSpringOmega = 15.0;
constexpr CGFloat kGlideMinDeltaPt = 0.5;
constexpr CGFloat kGlideSettleOffsetPt = 0.25;
constexpr CGFloat kGlideSettleVelocityPtPerSec = 1.0;
constexpr CGFloat kGlideMaxDeltaViewportRatio = 0.5;
constexpr CGFloat kGlideMaxOffsetViewportRatio = 0.55;
constexpr CFTimeInterval kGlideMaxFrameDt = 1.0 / 20.0;

// Pure layout Y offset from `view` up to `ancestor`, unaffected by `layer.sublayerTransform`.
CGFloat layoutOriginYInAncestor(UIView *view, UIView *ancestor)
{
  CGFloat y = 0.0;
  UIView *cursor = view;
  while (cursor != nil && cursor != ancestor) {
    y += cursor.frame.origin.y;
    cursor = cursor.superview;
  }
  return (cursor == ancestor) ? y : NAN;
}
} // namespace

@class PaseoScrollViewComponentView;

// Weak proxy so CADisplayLink never creates a retain cycle with the scroll view.
@interface PaseoGlideDisplayLinkProxy : NSObject
@property (nonatomic, weak) PaseoScrollViewComponentView *target;
- (instancetype)initWithTarget:(PaseoScrollViewComponentView *)target;
- (void)onDisplayLink:(CADisplayLink *)link;
@end

/**
 * React Native's scroll view with three maintainVisibleContentPosition corrections, plus a
 * zero-idle-cost native spring glide while following streaming output (`paseo-end-pin`).
 *
 * An anchor removed by the mount it anchors. React Native picks the anchor before the mount and
 * moves the offset by the anchor's movement after it. When the mount removes that view, its frame
 * after the mount no longer describes the content, and the offset jumps by an unrelated amount.
 * Android keeps a removed view's last frame, so it keeps the offset. This class keeps the offset on
 * iOS too.
 * The chat timeline hits this when it stops following its end: the same mount removes the end pin
 * and opens the disclosure the reader tapped.
 * React Native 0.88 skips the adjustment for a removed anchor
 * (https://github.com/react/react-native/pull/57294). Its view-registry tag check matches the check
 * here; its superview check also skips anchors that removeClippedSubviews detached
 * (https://github.com/react/react-native/issues/58910). Remove this part once the installed React
 * Native includes the tag check.
 *
 * The chat timeline's end pin during a drag. While the timeline follows its end, a zero-height view
 * at the bottom of the content (native ID "paseo-end-pin", packages/app/src/agent-stream/
 * native-end-pin.tsx) is the anchor, so every line that mounts scrolls the content by its height.
 * A drag owns the offset from the frame it begins, and JS removes the pin only a round trip later.
 * While the user drags, a mount anchored on the pin keeps the offset, so the line grows below the
 * rows under the finger. Android's PaseoScrollView does the same.
 *
 * A shrink at the end. A mount that shrinks the content sets the smaller contentSize, and UIKit
 * clamps contentOffset to the new end. React Native then adds the anchor's movement to the clamped
 * offset, so the shrink is applied twice and the viewport lands above the content it kept.
 * The chat timeline hits this when a finished turn folds while the end pin follows the latest row.
 * https://github.com/react/react-native/issues/58578
 * Remove once https://github.com/react/react-native/pull/58695 ships; it keeps the pre-mount
 * offset and clamps after the adjustment, as this class does.
 *
 * Silky upward glide during streaming (`paseo-end-pin`). Rather than animating `contentOffset`
 * (which floods JS `onScroll` every frame and fights LegendList / MVCP), `contentOffset` lands
 * immediately at the true native end while `[self paseoScrollContentView].layer.sublayerTransform` compensates
 * the upward shift and decays back to identity on a critically-damped native spring capped at 60Hz.
 * Neither Fabric (`layer.transform`) nor `RCTScrollViewComponentView` (`containerView.frame` / RTL
 * transform) writes `contentView.layer.sublayerTransform`. The `CADisplayLink` invalidates the
 * instant the spring settles (zero idle frames), and `scrollViewWillBeginDragging:` folds any
 * residual visual offset back into `contentOffset` so finger takeover is pixel-locked.
 */
@interface RCTScrollViewComponentView (PaseoScrollViewDelegate) <UIScrollViewDelegate>
@end

@interface PaseoScrollViewComponentView : RCTScrollViewComponentView
- (void)stepGlideDisplayLink:(CADisplayLink *)link;
@end

@implementation PaseoGlideDisplayLinkProxy

- (instancetype)initWithTarget:(PaseoScrollViewComponentView *)target
{
  if (self = [super init]) {
    _target = target;
  }
  return self;
}

- (void)onDisplayLink:(CADisplayLink *)link
{
  PaseoScrollViewComponentView *strongTarget = _target;
  if (strongTarget != nil) {
    [strongTarget stepGlideDisplayLink:link];
  } else {
    [link invalidate];
  }
}

@end

@implementation PaseoScrollViewComponentView {
  CGPoint _offsetBeforeMount;
  CGSize _boundsSizeBeforeMount;
  __weak UIView *_anchorBeforeMount;
  NSInteger _anchorTagBeforeMount;
  __weak UIView *_glideRefViewBeforeMount;
  NSInteger _glideRefTagBeforeMount;
  CGFloat _glideRefOriginYBeforeMount;
  BOOL _hadGlideRefBeforeMount;

  __weak UIView *_glideContentView;
  CADisplayLink *_glideDisplayLink;
  CFTimeInterval _glideLastTimestamp;
  CGFloat _glideOffsetY;
  CGFloat _glideVelocityY;
  CGFloat _foldedGlideOffset;
  CGSize _glideViewportSize;
  BOOL _shouldSnapFoldedEndOnRelease;
  BOOL _allowGlideDuringDrag;
}

// Replaces React Native's class for the ScrollView component. The factory looks a component up the
// first time it mounts, so the registration has to come before the first surface.
+ (void)load
{
  [[RCTComponentViewFactory currentComponentViewFactory] registerComponentViewClass:self];
}

// iOS 26 blurs a scroll view's edges and places the blur in the scroll view's own coordinates,
// ignoring transforms. The keyboard lifts the chat with a translateY, so on iPhones the blur lands
// over the readable chat and stays until the next scroll (#7883). React Native hides it for
// inverted lists for the same reason (https://github.com/react/react-native/pull/58684). The app
// draws its own header fade, so every edge is hidden; hiding only top and bottom leaves the side
// effects, which also cover a transformed list on device.
- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    // The iOS status-bar tap region can overlap app header buttons (#11027).
    self.scrollView.scrollsToTop = NO;
#if defined(__IPHONE_26_0) && __IPHONE_OS_VERSION_MAX_ALLOWED >= __IPHONE_26_0
    if (@available(iOS 26.0, *)) {
      UIScrollView *scrollView = self.scrollView;
      scrollView.topEdgeEffect.hidden = YES;
      scrollView.bottomEdgeEffect.hidden = YES;
      scrollView.leftEdgeEffect.hidden = YES;
      scrollView.rightEdgeEffect.hidden = YES;
    }
#endif
  }
  return self;
}

- (void)dealloc
{
  _foldedGlideOffset = 0.0;
  _shouldSnapFoldedEndOnRelease = NO;
  [self resetGlideImmediate];
}

- (void)didMoveToWindow
{
  [super didMoveToWindow];
  if (self.window == nil) {
    _foldedGlideOffset = 0.0;
    _shouldSnapFoldedEndOnRelease = NO;
    [self resetGlideImmediate];
  }
}

- (void)prepareForRecycle
{
  _foldedGlideOffset = 0.0;
  _shouldSnapFoldedEndOnRelease = NO;
  [self resetGlideImmediate];
  [super prepareForRecycle];
}

- (void)scrollViewWillBeginDragging:(UIScrollView *)scrollView
{
  // Dispatch `onScrollBeginDrag` and set `_isUserTriggeredScrolling` before folding any residual
  // glide offset into `contentOffset`, so JS sees user-scroll ownership before the offset write.
  [super scrollViewWillBeginDragging:scrollView];

  _foldedGlideOffset = 0.0;
  _shouldSnapFoldedEndOnRelease = NO;
  if (_glideOffsetY > 0.01) {
    CGFloat minY = -scrollView.adjustedContentInset.top;
    CGFloat maxY = [self maxOffsetY];
    CGFloat currentY = scrollView.contentOffset.y;
    CGFloat targetY = MAX(minY, MIN(maxY, currentY - _glideOffsetY));
    CGFloat folded = currentY - targetY;
    CGFloat residual = MAX(0.0, _glideOffsetY - folded);

    if (folded > 0.01) {
      _foldedGlideOffset = folded;
      scrollView.contentOffset = CGPointMake(scrollView.contentOffset.x, targetY);
    }

    if (residual <= 0.25) {
      [self resetGlideImmediate];
    } else {
      // Short list at top bound cannot fold all residual offset into `contentOffset`; let the
      // spring finish decaying smoothly to 0 instead of snapping on finger down.
      _glideOffsetY = residual;
      _allowGlideDuringDrag = YES;
      _glideViewportSize = scrollView.bounds.size;
      [self applyGlideTransformToContentView:[self paseoScrollContentView]];
      [self ensureGlideDisplayLink];
    }
  }
}

- (void)scrollViewWillEndDragging:(UIScrollView *)scrollView
                     withVelocity:(CGPoint)velocity
              targetContentOffset:(inout CGPoint *)targetContentOffset
{
  _shouldSnapFoldedEndOnRelease = NO;
  if (_foldedGlideOffset > 0.01) {
    CGFloat maxY = [self maxOffsetY];
    CGFloat foldFloor = maxY - _foldedGlideOffset - 2.0;
    // Folding residual glide into `contentOffset` at drag start leaves the offset `folded` points
    // short of `maxY`. If the user merely touched or nudged the list without scrolling upward past
    // that folded range, snap the release target back to `maxY` so JS does not falsely detach
    // bottom-follow or leave the latest lines clipped.
    if (velocity.y >= -0.05 && targetContentOffset->y >= foldFloor && targetContentOffset->y < maxY) {
      targetContentOffset->y = maxY;
      _shouldSnapFoldedEndOnRelease = YES;
    }
  }
  [super scrollViewWillEndDragging:scrollView
                      withVelocity:velocity
               targetContentOffset:targetContentOffset];
}

- (void)scrollViewDidEndDragging:(UIScrollView *)scrollView willDecelerate:(BOOL)decelerate
{
  BOOL shouldSnap = _shouldSnapFoldedEndOnRelease;
  _foldedGlideOffset = 0.0;
  _shouldSnapFoldedEndOnRelease = NO;
  if (!decelerate && shouldSnap) {
    CGFloat maxY = [self maxOffsetY];
    if (scrollView.contentOffset.y < maxY - 0.5) {
      scrollView.contentOffset = CGPointMake(scrollView.contentOffset.x, maxY);
    }
  }
  [super scrollViewDidEndDragging:scrollView willDecelerate:decelerate];
}

- (void)mountingTransactionWillMount:(const MountingTransaction &)transaction
                withSurfaceTelemetry:(const SurfaceTelemetry &)surfaceTelemetry
{
  UIScrollView *scrollView = self.scrollView;
  _offsetBeforeMount = scrollView.contentOffset;
  _boundsSizeBeforeMount = scrollView.bounds.size;
  _anchorBeforeMount = [self visibleContentAnchor];
  _anchorTagBeforeMount = _anchorBeforeMount.tag;
  _hadGlideRefBeforeMount = NO;
  _glideRefViewBeforeMount = nil;
  _glideRefTagBeforeMount = 0;

  if ([self isEndPin:_anchorBeforeMount]) {
    UIView *contentView = [self paseoScrollContentView];
    UIView *refView = [self glideReferenceViewInContentView:contentView];
    CGFloat originY = (refView != nil) ? layoutOriginYInAncestor(refView, contentView) : NAN;
    if (refView != nil && !std::isnan(originY)) {
      _glideRefViewBeforeMount = refView;
      _glideRefTagBeforeMount = refView.tag;
      _glideRefOriginYBeforeMount = originY;
      _hadGlideRefBeforeMount = YES;
    }
  }

  [super mountingTransactionWillMount:transaction withSurfaceTelemetry:surfaceTelemetry];
}

- (void)mountingTransactionDidMount:(const MountingTransaction &)transaction
               withSurfaceTelemetry:(const SurfaceTelemetry &)surfaceTelemetry
{
  // The view registry sets a removed view's tag to 0; a released view reads nil here.
  BOOL isAnchorRemoved = _anchorTagBeforeMount != 0 && _anchorBeforeMount.tag != _anchorTagBeforeMount;
  if (isAnchorRemoved || (self.scrollView.isDragging && [self isEndPin:_anchorBeforeMount])) {
    if (!_allowGlideDuringDrag) {
      [self resetGlideImmediate];
    }
    // Without the content-position props, React Native's mount completes without moving the offset.
    SharedViewProps props = _props;
    _props = ScrollViewShadowNode::defaultSharedProps();
    [super mountingTransactionDidMount:transaction withSurfaceTelemetry:surfaceTelemetry];
    _props = props;
    return;
  }
  if (![self didClampOffsetDuringMount]) {
    [super mountingTransactionDidMount:transaction withSurfaceTelemetry:surfaceTelemetry];
    [self maybeStartStreamGlideAfterMount];
    return;
  }
  UIScrollView *scrollView = self.scrollView;
  scrollView.contentOffset = _offsetBeforeMount;
  [super mountingTransactionDidMount:transaction withSurfaceTelemetry:surfaceTelemetry];
  CGFloat y = MAX(MIN(scrollView.contentOffset.y, [self maxOffsetY]), -scrollView.adjustedContentInset.top);
  if (y != scrollView.contentOffset.y) {
    scrollView.contentOffset = CGPointMake(scrollView.contentOffset.x, y);
  }
  [self maybeStartStreamGlideAfterMount];
}

- (BOOL)isStreamGlideEligible
{
  UIScrollView *scrollView = self.scrollView;
  if (![self isEndPin:_anchorBeforeMount]) {
    return NO;
  }
  if (scrollView.isTracking || scrollView.isDragging || scrollView.isDecelerating) {
    return NO;
  }
  if (self.window == nil || self.hidden || self.alpha < 0.01) {
    return NO;
  }
  if (UIAccessibilityIsReduceMotionEnabled() || UIAccessibilityIsVoiceOverRunning() ||
      NSProcessInfo.processInfo.isLowPowerModeEnabled) {
    return NO;
  }
  if (!CGSizeEqualToSize(_boundsSizeBeforeMount, scrollView.bounds.size)) {
    return NO;
  }
  return scrollView.bounds.size.height > 1.0;
}

- (void)maybeStartStreamGlideAfterMount
{
  if (![self isStreamGlideEligible]) {
    if (!_allowGlideDuringDrag) {
      [self resetGlideImmediate];
    }
    return;
  }

  UIScrollView *scrollView = self.scrollView;
  UIView *contentView = [self paseoScrollContentView];
  if (contentView == nil) {
    [self resetGlideImmediate];
    return;
  }

  // Require a valid pre-mount visible reference row so offscreen height changes above the viewport
  // (where the visible row stays put on screen while `contentOffset.y` grows) produce `upwardShift
  // == 0` and never trigger a phantom bounce.
  BOOL refValid = _hadGlideRefBeforeMount && _glideRefTagBeforeMount != 0 &&
      _glideRefViewBeforeMount != nil && _glideRefViewBeforeMount.tag == _glideRefTagBeforeMount &&
      _glideRefViewBeforeMount.superview != nil &&
      [_glideRefViewBeforeMount isDescendantOfView:contentView];
  if (!refValid) {
    return;
  }

  CGFloat originYAfter = layoutOriginYInAncestor(_glideRefViewBeforeMount, contentView);
  if (std::isnan(originYAfter)) {
    return;
  }
  CGFloat screenYBefore = _glideRefOriginYBeforeMount - _offsetBeforeMount.y;
  CGFloat screenYAfter = originYAfter - scrollView.contentOffset.y;
  CGFloat upwardShift = screenYBefore - screenYAfter;

  CGFloat viewportHeight = scrollView.bounds.size.height;
  if (upwardShift > viewportHeight * kGlideMaxDeltaViewportRatio) {
    [self resetGlideImmediate];
    return;
  }

  if (upwardShift < -kGlideMinDeltaPt) {
    // Content collapsed or shrunk; never leave a stale downward visual compensation.
    [self resetGlideImmediate];
    return;
  }

  if (upwardShift < kGlideMinDeltaPt) {
    return;
  }

  _allowGlideDuringDrag = NO;
  _glideViewportSize = scrollView.bounds.size;
  CGFloat maxOffset = viewportHeight * kGlideMaxOffsetViewportRatio;
  _glideOffsetY = MIN(_glideOffsetY + upwardShift, maxOffset);
  [self applyGlideTransformToContentView:contentView];
  [self ensureGlideDisplayLink];
}

// Pick the first visible rendered message row inside `paseoScrollContentView` (skipping
// `paseo-end-pin`, `ListHeaderComponent` tagged `paseo-history-start`, and empty spacer views like
// `AlignItemsAtEndSpacer`). Comparing that row's pure layout Y minus `contentOffset.y` before and
// after mount handles 1-row short lists, multi-row short lists, crossing viewport height, and long
// scrollable lists uniformly, while yielding 0 when an offscreen row above the viewport resizes.
- (UIView *)glideReferenceViewInContentView:(UIView *)contentView
{
  if (contentView == nil) {
    return nil;
  }
  CGFloat offsetY = self.scrollView.contentOffset.y;
  UIView *bestContainer = nil;
  NSUInteger bestContainerVisibleChildren = 0;
  UIView *bestChild = nil;
  CGFloat bestChildOriginY = CGFLOAT_MAX;

  for (UIView *child in contentView.subviews) {
    if (child.hidden || [self isEndPin:child] || [self isHistoryStartView:child] ||
        child.frame.size.height <= 0.5) {
      continue;
    }
    if (child.subviews.count == 0) {
      continue;
    }
    if (CGRectGetMaxY(child.frame) <= offsetY) {
      continue;
    }
    if (child.frame.origin.y < bestChildOriginY) {
      bestChildOriginY = child.frame.origin.y;
      bestChild = child;
    }
    if (child.subviews.count >= 2) {
      NSUInteger visibleCount = 0;
      for (UIView *sub in child.subviews) {
        if (!sub.hidden && sub.frame.size.height > 0.5) {
          visibleCount += 1;
        }
      }
      if (visibleCount >= 2 && visibleCount > bestContainerVisibleChildren) {
        bestContainerVisibleChildren = visibleCount;
        bestContainer = child;
      }
    }
  }

  // Prefer the items layer container (`ContainersLayer`) regardless of whether the list is shorter
  // or taller than the viewport, then descend one level to its first visible row so short lists
  // track actual message rows (not the top header) and long lists ignore offscreen growth above
  // the viewport.
  UIView *containerToDescend = bestContainer;
  if (containerToDescend != nil) {
    UIView *bestRow = nil;
    CGFloat bestRowOriginY = CGFLOAT_MAX;
    CGFloat containerOriginY = containerToDescend.frame.origin.y;
    for (UIView *row in containerToDescend.subviews) {
      if (row.hidden || row.frame.size.height <= 0.5) {
        continue;
      }
      CGFloat rowTop = containerOriginY + row.frame.origin.y;
      CGFloat rowBottom = rowTop + row.frame.size.height;
      if (rowBottom > offsetY && rowTop < bestRowOriginY) {
        bestRowOriginY = rowTop;
        bestRow = row;
      }
    }
    if (bestRow != nil) {
      return bestRow;
    }
  }
  return bestChild;
}

- (void)applyGlideTransformToContentView:(UIView *)contentView
{
  if (_glideContentView != nil && _glideContentView != contentView) {
    [CATransaction begin];
    [CATransaction setDisableActions:YES];
    _glideContentView.layer.sublayerTransform = CATransform3DIdentity;
    [CATransaction commit];
  }
  _glideContentView = contentView;
  if (contentView == nil) {
    return;
  }
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  contentView.layer.sublayerTransform =
      (_glideOffsetY > 0.0) ? CATransform3DMakeTranslation(0.0, _glideOffsetY, 0.0) : CATransform3DIdentity;
  [CATransaction commit];
}

- (void)ensureGlideDisplayLink
{
  if (_glideDisplayLink != nil) {
    return;
  }
  _glideLastTimestamp = 0.0;
  PaseoGlideDisplayLinkProxy *proxy = [[PaseoGlideDisplayLinkProxy alloc] initWithTarget:self];
  CADisplayLink *link = [CADisplayLink displayLinkWithTarget:proxy selector:@selector(onDisplayLink:)];
  if (@available(iOS 15.0, *)) {
    link.preferredFrameRateRange = CAFrameRateRangeMake(30.0f, 60.0f, 60.0f);
  }
  [link addToRunLoop:[NSRunLoop mainRunLoop] forMode:NSRunLoopCommonModes];
  _glideDisplayLink = link;
}

- (void)stepGlideDisplayLink:(CADisplayLink *)link
{
  UIScrollView *scrollView = self.scrollView;
  BOOL blockedByGesture = !_allowGlideDuringDrag && (scrollView.isDragging || scrollView.isDecelerating);
  BOOL viewportChanged = !CGSizeEqualToSize(_glideViewportSize, CGSizeZero) &&
      !CGSizeEqualToSize(_glideViewportSize, scrollView.bounds.size);
  if (self.window == nil || self.hidden || blockedByGesture || viewportChanged ||
      UIAccessibilityIsReduceMotionEnabled() || UIAccessibilityIsVoiceOverRunning() ||
      NSProcessInfo.processInfo.isLowPowerModeEnabled) {
    [self resetGlideImmediate];
    return;
  }

  CFTimeInterval timestamp = link.timestamp;
  CFTimeInterval dt = (_glideLastTimestamp > 0.0) ? (timestamp - _glideLastTimestamp) : (1.0 / 60.0);
  _glideLastTimestamp = timestamp;
  if (dt < 0.0) {
    dt = 0.0;
  } else if (dt > kGlideMaxFrameDt) {
    dt = kGlideMaxFrameDt;
  }

  // Exact analytical integration for critically-damped spring targeting 0:
  // x(dt) = (x0 + (v0 + w*x0)*dt) * exp(-w*dt)
  // v(dt) = (v0 - w*(v0 + w*x0)*dt) * exp(-w*dt)
  CGFloat decay = (CGFloat)std::exp(-kGlideSpringOmega * dt);
  CGFloat b = _glideVelocityY + kGlideSpringOmega * _glideOffsetY;
  _glideOffsetY = (_glideOffsetY + b * dt) * decay;
  _glideVelocityY = (_glideVelocityY - kGlideSpringOmega * b * dt) * decay;

  if (std::fabs(_glideOffsetY) < kGlideSettleOffsetPt &&
      std::fabs(_glideVelocityY) < kGlideSettleVelocityPtPerSec) {
    [self resetGlideImmediate];
    return;
  }

  if (_glideOffsetY < 0.0) {
    _glideOffsetY = 0.0;
    _glideVelocityY = 0.0;
    [self resetGlideImmediate];
    return;
  }

  [self applyGlideTransformToContentView:[self paseoScrollContentView]];
}

- (void)resetGlideImmediate
{
  if (_glideDisplayLink != nil) {
    [_glideDisplayLink invalidate];
    _glideDisplayLink = nil;
  }
  _glideLastTimestamp = 0.0;
  _glideOffsetY = 0.0;
  _glideVelocityY = 0.0;
  _glideViewportSize = CGSizeZero;
  _allowGlideDuringDrag = NO;
  UIView *targetView = _glideContentView != nil ? _glideContentView : [self paseoScrollContentView];
  if (targetView != nil) {
    [CATransaction begin];
    [CATransaction setDisableActions:YES];
    targetView.layer.sublayerTransform = CATransform3DIdentity;
    [CATransaction commit];
  }
  _glideContentView = nil;
}

// UIKit moved the offset to the new end while the mount set a smaller contentSize. A user scroll
// never gets here: React Native keeps the offset through contentSize changes while the user scrolls.
- (BOOL)didClampOffsetDuringMount
{
  const auto &props = static_cast<const ScrollViewProps &>(*_props);
  if (!props.maintainVisibleContentPosition) {
    return NO;
  }
  CGFloat y = self.scrollView.contentOffset.y;
  return y < _offsetBeforeMount.y - 0.5 && ABS(y - [self maxOffsetY]) <= 0.5;
}

// The view React Native anchors on for vertical content: the first content child from
// minIndexForVisible that reaches into the viewport, or the last one.
- (UIView *)visibleContentAnchor
{
  const auto &props = static_cast<const ScrollViewProps &>(*_props);
  UIScrollView *scrollView = self.scrollView;
  if (!props.maintainVisibleContentPosition || scrollView.contentSize.width > self.frame.size.width) {
    return nil;
  }
  NSArray<UIView *> *children = [self paseoScrollContentView].subviews;
  NSUInteger first = props.maintainVisibleContentPosition.value().minIndexForVisible;
  for (NSUInteger index = first; index < children.count; ++index) {
    UIView *child = children[index];
    if (CGRectGetMaxY(child.frame) > scrollView.contentOffset.y || index == children.count - 1) {
      return child;
    }
  }
  return nil;
}

- (BOOL)isEndPin:(UIView *)view
{
  return [view isKindOfClass:[RCTViewComponentView class]] &&
      [((RCTViewComponentView *)view).nativeId isEqualToString:@"paseo-end-pin"];
}

- (BOOL)isHistoryStartView:(UIView *)view
{
  if ([view isKindOfClass:[RCTViewComponentView class]] &&
      [((RCTViewComponentView *)view).nativeId isEqualToString:@"paseo-history-start"]) {
    return YES;
  }
  for (UIView *sub in view.subviews) {
    if ([sub isKindOfClass:[RCTViewComponentView class]] &&
        [((RCTViewComponentView *)sub).nativeId isEqualToString:@"paseo-history-start"]) {
      return YES;
    }
  }
  return NO;
}

// Not `contentView`: that name would override RCTViewComponentView's getter, which
// react-native-gesture-handler reads to pick the view a gesture binds to. Bound to the content
// child, a bottom sheet's scroll gesture loses its pairing with the scroll view, so body drags
// neither expand the sheet nor scroll the list until the sheet is at its top detent.
- (UIView *)paseoScrollContentView
{
  for (UIView *child in self.containerView.subviews) {
    if (![child conformsToProtocol:@protocol(RCTCustomPullToRefreshViewProtocol)]) {
      return child;
    }
  }
  return nil;
}

- (CGFloat)maxOffsetY
{
  UIScrollView *scrollView = self.scrollView;
  return MAX(
      scrollView.contentSize.height - scrollView.bounds.size.height + scrollView.adjustedContentInset.bottom,
      -scrollView.adjustedContentInset.top);
}

@end
